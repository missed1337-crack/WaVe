package quest.nuvo.player.web

import android.annotation.SuppressLint
import android.util.Log
import android.webkit.HttpAuthHandler
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject
import quest.nuvo.player.App

/**
 * YouTube's own scripts run here, in a page on www.youtube.com that shows nothing and reaches nothing of the player.
 * electron/youtube/service.ts is the desktop's version; the page (src/android/youtube.ts) opens and closes it.
 */
@SuppressLint("SetJavaScriptEnabled")
class Worker(private val app: App, private val page: Page) {
    private var view: WebView? = null
    private var reply: JavaScriptReplyProxy? = null
    private var contentsId = 0

    fun open(id: Int) {
        close()
        contentsId = id
        val opened = WebView(app)
        view = opened
        opened.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            userAgentString = Page.browserAgent(userAgentString)
        }
        opened.webViewClient = Client(id)
        opened.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) = request.deny()
        }
        WebViewCompat.addWebMessageListener(opened, "nuvoWorker", setOf(SITE)) { _, message, _, isMainFrame, proxy ->
            if (!isMainFrame || id != contentsId) return@addWebMessageListener
            reply = proxy
            message.data?.let { receive(id, JSONObject(it), proxy) }
        }
        opened.loadUrl("$SITE/robots.txt")
    }

    fun send(id: Int, job: JSONObject) {
        if (id == contentsId) reply?.postMessage(JSONObject().put("event", "job").put("payload", job).toString())
    }

    fun close(id: Int = contentsId) {
        if (id != contentsId) return
        contentsId = 0
        reply = null
        view?.destroy()
        view = null
    }

    private fun receive(id: Int, message: JSONObject, proxy: JavaScriptReplyProxy) {
        when (message.optString("op")) {
            "hello" -> page.emit("worker.hello", JSONObject().put("contentsId", id))
            "done" -> page.emit("worker.done", JSONObject().put("contentsId", id).put("message", message.opt("args")))
            "script" -> app.background.execute {
                val answer = JSONObject().put("id", message.getInt("id"))
                try {
                    answer.put("value", download(message.getJSONObject("args").getString("url")))
                } catch (error: Exception) {
                    answer.put("error", error.message ?: "download failed")
                }
                app.main.post { if (id == contentsId) proxy.postMessage(answer.toString()) }
            }
        }
    }

    /** Redirects are followed by hand so every step is checked against the list. */
    private fun download(first: String): String {
        var url = URL(first)
        repeat(4) {
            if (url.protocol != "https" || url.host !in SCRIPT_HOSTS) throw IOException("interpreter host refused")
            val connection = url.openConnection(app.proxy.forDownload()) as HttpURLConnection
            try {
                connection.instanceFollowRedirects = false
                connection.connectTimeout = 20_000
                connection.readTimeout = 20_000
                val status = connection.responseCode
                if (status in 300..399) {
                    url = URL(url, connection.getHeaderField("Location") ?: throw IOException("redirect without location"))
                    return@repeat
                }
                if (status != 200) throw IOException("interpreter answered $status")
                return connection.inputStream.use(::readCapped)
            } finally {
                connection.disconnect()
            }
        }
        throw IOException("interpreter redirect limit")
    }

    private fun readCapped(stream: InputStream): String {
        val out = java.io.ByteArrayOutputStream()
        val chunk = ByteArray(64 * 1024)
        while (true) {
            val read = stream.read(chunk)
            if (read < 0) return out.toString("UTF-8")
            out.write(chunk, 0, read)
            if (out.size() > SCRIPT_MAX_BYTES) throw IOException("interpreter too large")
        }
    }

    private inner class Client(private val id: Int) : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url
            if (request.isForMainFrame) return html("<!doctype html><meta charset=\"utf-8\"><script src=\"$SCRIPT\"></script>")
            if (url.host != "www.youtube.com") return null
            if (url.path == SCRIPT) return WebResourceResponse("text/javascript", "utf-8", app.assets.open("worker/yt-worker.js"))
            // the page asks for another User-Agent this way; only the Rust server can send it
            val agent = request.requestHeaders.entries.find { it.key.equals("x-nuvo-ua", ignoreCase = true) }?.value
            if (agent == null || request.method != "GET") return null
            return try {
                val answer = app.core.open("GET", "/x/www.youtube.com${url.encodedPath}${url.encodedQuery?.let { "?$it" } ?: ""}", headers = mapOf("X-Nuvo-Ua" to agent)).use { it.answer() }
                WebResourceResponse("text/html", "utf-8", answer.status, "Answer", emptyMap(), answer.body.inputStream())
            } catch (error: IOException) {
                Log.w(Page.TAG, "the TV page did not load", error)
                WebResourceResponse("text/plain", "utf-8", 502, "Bad Gateway", emptyMap(), "".byteInputStream())
            }
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) page.emit("worker.failed", JSONObject().put("contentsId", id).put("reason", "${error.errorCode} ${error.description}"))
        }

        override fun onReceivedHttpAuthRequest(view: WebView, handler: HttpAuthHandler, host: String, realm: String) = app.proxy.answer(handler, host)

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            close(id)
            page.emit("worker.gone", JSONObject().put("contentsId", id))
            return true
        }

        private fun html(text: String) = WebResourceResponse("text/html", "utf-8", text.byteInputStream())
    }

    private companion object {
        const val SITE = "https://www.youtube.com"
        const val SCRIPT = "/nuvo-worker.js"
        const val SCRIPT_MAX_BYTES = 4_000_000
        val SCRIPT_HOSTS = setOf("www.google.com", "www.gstatic.com")
    }
}
