package quest.nuvo.player

import android.app.Application
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors
import quest.nuvo.player.core.Core
import quest.nuvo.player.core.ProxySettings
import quest.nuvo.player.web.Page

/** One core and one page per process; the activity only shows the page and the service keeps it alive. */
class App : Application() {
    val core by lazy { Core(this) }
    val proxy by lazy { ProxySettings(this, core) }
    val main = Handler(Looper.getMainLooper())
    val background = Executors.newCachedThreadPool()

    /** Main thread only. */
    var page: Page? = null
        private set
    private val waiting = mutableListOf<(Result<Page>) -> Unit>()

    fun withPage(ready: (Result<Page>) -> Unit) {
        page?.let { return ready(Result.success(it)) }
        waiting += ready
        if (waiting.size > 1) return
        background.execute {
            val started = runCatching {
                core.start()
                proxy.apply()
            }
            main.post {
                val result = started.mapCatching { Page(this).also { page = it } }
                waiting.toList().also { waiting.clear() }.forEach { it(result) }
            }
        }
    }

    /** The next opening builds a new page, for example after WebView's own process died. */
    fun forgetPage() {
        page?.destroy()
        page = null
    }
}

val android.content.Context.app get() = applicationContext as App
