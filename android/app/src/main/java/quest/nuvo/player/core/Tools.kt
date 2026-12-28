package quest.nuvo.player.core

import android.content.Context
import android.system.Os
import java.io.File

/**
 * Helper programs ship as `lib<name>.so`: Android runs programs only from the installed app's own folder.
 * The core looks for them by their usual names, so each gets a link.
 */
object Tools {
    private val names = mapOf("libffmpeg.so" to "ffmpeg")

    fun prepare(context: Context): File {
        val dir = File(context.filesDir, "tools").apply { mkdirs() }
        dir.listFiles()?.forEach(File::delete)
        for ((library, name) in names) {
            val program = File(context.applicationInfo.nativeLibraryDir, library)
            if (program.exists()) Os.symlink(program.path, File(dir, name).path)
        }
        return dir
    }
}
