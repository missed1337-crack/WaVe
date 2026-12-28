package quest.nuvo.player

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.result.contract.ActivityResultContract

/** One picker for one file or several; an empty answer means the user went back. */
class OpenFiles : ActivityResultContract<OpenFiles.Wanted, List<Uri>>() {
    class Wanted(val types: List<String>, val several: Boolean)

    override fun createIntent(context: Context, input: Wanted): Intent {
        // fonts and themes have no type every file manager knows, so a list by extension shows everything
        val types = input.types.filterNot { it.startsWith("font/") || it == "application/json" }
        val exact = types.isNotEmpty() && types.size == input.types.size
        return Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(if (exact && types.size == 1) types[0] else "*/*")
            .apply { if (exact && types.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray()) }
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, input.several)
    }

    override fun parseResult(resultCode: Int, intent: Intent?): List<Uri> {
        if (resultCode != Activity.RESULT_OK || intent == null) return emptyList()
        val several = intent.clipData?.let { clip -> List(clip.itemCount) { clip.getItemAt(it).uri } }
        return several ?: listOfNotNull(intent.data)
    }
}
