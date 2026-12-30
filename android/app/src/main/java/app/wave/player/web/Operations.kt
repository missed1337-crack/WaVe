package app.wave.player.web

import android.net.Uri
import android.util.Log
import java.io.File
import java.io.IOException
import org.json.JSONArray
import org.json.JSONObject
import app.wave.player.App
import app.wave.player.Notices
import app.wave.player.PlayerService
import app.wave.player.core.MusicFiles

/** What the page may ask of the app; src/android/shell.ts is the other side. Runs on the main thread. */
class Operations(private val app: App, private val page: Page) {
    private val files = MusicFiles(app)
    private var link: String? = null
    private var pageListens = false

    fun openLink(raw: String) {
        if (pageListens) page.emit("link", raw) else link = raw
    }

    fun handle(message: JSONObject, reply: (JSONObject) -> Unit) {
        val id = message.optInt("id")
        val args = message.optJSONObject("args") ?: JSONObject()
        val answer = { value: Any? -> if (id != 0) reply(JSONObject().put("id", id).put("value", value ?: JSONObject.NULL)) }
        val fail = { error: Throwable ->
            Log.w(Page.TAG, "${message.optString("op")} failed", error)
            if (id != 0) reply(JSONObject().put("id", id).put("error", error.message ?: "failed"))
        }
        try {
            run(message.getString("op"), args, answer, fail)
        } catch (error: Exception) {
            fail(error)
        }
    }

    private fun run(op: String, args: JSONObject, answer: (Any?) -> Unit, fail: (Throwable) -> Unit) {
        fun later(work: () -> Any?) = app.background.execute {
            val result = runCatching(work)
            app.main.post { result.fold(answer, fail) }
        }
        when (op) {
            "app.ready", "app.quitReady" -> if (op == "app.quitReady") PlayerService.quitReady(app)
            "app.haptic" -> page.touchFeel(args.optString("kind"))
            "app.toBackground" -> answer(page.activity?.moveTaskToBack(true))
            "app.quit" -> answer(PlayerService.quit(app))
            "app.notify" -> answer(page.activity == null && Notices.show(app, args.getString("title"), args.getString("body")))
            "app.openUrl" -> page.openOutside(Uri.parse(args.getString("url")))

            "player.state" -> PlayerService.update(app, args)
            "player.labels" -> Unit

            "proxy.get" -> answer(app.proxy.view())
            "proxy.set" -> later {
                app.proxy.set(args).also { if (it.optBoolean("ok")) page.emit("network") }
            }
            "core.status" -> answer("ready")

            "link.take" -> {
                pageListens = true
                answer(link)
                link = null
            }

            "file.save" -> {
                val shown = page.activity ?: return answer(false)
                shown.createFile(args.getString("name")) { target ->
                    if (target == null) answer(false) else later { files.write(target, args.getString("text").toByteArray()) }
                }
            }
            "file.saved" -> files.announce(File(args.getString("path")))
            "file.show" -> answer(files.show(File(args.getString("path"))))

            "local.addFolder" -> withMusicAccess(answer) { shown ->
                shown.pickFolder { tree ->
                    val folder = tree?.let(files::folderOf)
                    when {
                        tree == null -> answer(null)
                        folder == null -> answer(JSONObject().put("error", "this folder cannot be read directly"))
                        else -> later { files.addRoot(folder.path) }
                    }
                }
            }
            "local.addFiles" -> withMusicAccess(answer) { shown ->
                shown.pickFiles(listOf("audio/*"), true) { picked -> if (picked.isEmpty()) answer(null) else later { files.addFiles(picked) } }
            }
            "local.show" -> later { files.showTrack(args.getString("trackId")) }

            "export.files" -> withMusicAccess(answer) { later { files.export(args) } }
            "export.document" -> exportDocument(args, answer, ::later)

            "fonts.list" -> later { JSONObject().put("ok", true).put("families", JSONArray(systemFonts())) }
            "cache.usage" -> later { cacheUsage() }
            "cache.clear" -> {
                page.view.clearCache(true)
                answer(true)
            }
            "storage.save" -> app.background.execute { saveStorage(args) }

            "worker.open" -> page.worker.open(args.getInt("contentsId"))
            "worker.job" -> page.worker.send(args.getInt("contentsId"), args.getJSONObject("job"))
            "worker.close" -> page.worker.close(args.getInt("contentsId"))

            "account.open" -> page.accounts.open(args.getString("service"), page.activity, answer)
            "account.call" -> page.accounts.call(args.getString("service"), args.getString("path"), args.getJSONObject("params"), answer)
            "account.close" -> answer(page.accounts.close(args.getString("service")).let { true })
            "account.forget" -> answer(page.accounts.forget(args.getString("service")).let { true })

            else -> throw IOException("unknown operation $op")
        }
    }

    private fun withMusicAccess(answer: (Any?) -> Unit, run: (app.wave.player.MainActivity) -> Unit) {
        val shown = page.activity ?: return answer(null)
        shown.askFor(MusicFiles.PERMISSION) { granted ->
            if (granted) run(shown) else answer(JSONObject().put("error", "access to music was not given"))
        }
    }

    private fun exportDocument(args: JSONObject, answer: (Any?) -> Unit, later: (() -> Any?) -> Unit) {
        val shown = page.activity ?: return answer(null)
        val request = files.document(args) ?: return answer(JSONObject().put("error", "bad request"))
        shown.createFile(request.name) { target ->
            if (target == null) return@createFile answer(null)
            later {
                val document = app.core.call("GET", request.route)
                if (!document.ok) return@later files.errorOf(document)
                files.write(target, document.body)
                JSONObject().put("path", request.name)
            }
        }
    }

    private fun systemFonts() = File("/system/fonts").list().orEmpty()
        .filter { it.endsWith("-Regular.ttf") }
        .map { it.removeSuffix("-Regular.ttf").replace(Regex("([a-z])([A-Z])"), "$1 $2") }
        .sorted()

    private fun cacheUsage(): JSONObject {
        val web = app.getDir("webview", 0)
        fun size(vararg names: String) = names.sumOf { name -> File(web, "Default/$name").walk().filter(File::isFile).sumOf(File::length) }
        val http = File(app.cacheDir, "WebView").walk().filter(File::isFile).sumOf(File::length)
        return JSONObject()
            .put("httpCacheBytes", http)
            .put("codeCacheBytes", size("Code Cache"))
            .put("localStorageBytes", size("Local Storage"))
            .put("indexedDbBytes", size("IndexedDB"))
            .put("serviceWorkerBytes", size("Service Worker"))
            .put("blobBytes", size("blob_storage"))
            .put("path", "")
    }

    @Synchronized
    private fun saveStorage(copy: JSONObject) {
        val temporary = File(app.filesDir, "${Page.STORAGE_COPY}.tmp")
        temporary.writeText(copy.toString())
        temporary.renameTo(File(app.filesDir, Page.STORAGE_COPY))
    }
}
