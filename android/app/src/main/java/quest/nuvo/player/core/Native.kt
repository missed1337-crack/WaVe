package quest.nuvo.player.core

import android.content.Context

/** core/crates/android/src/lib.rs */
object Native {
    init {
        System.loadLibrary("nuvo_core")
    }

    @JvmStatic external fun start(context: Context, options: String): Int

    @JvmStatic external fun failure(): String
}
