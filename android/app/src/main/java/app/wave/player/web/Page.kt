package app.wave.player.web

import android.annotation.SuppressLint
import android.content.MutableContextWrapper
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.HttpAuthHandler
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.util.Log
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.File
import java.io.FileNotFoundException
import org.json.JSONObject
import app.wave.player.App
import app.wave.player.BuildConfig
import app.wave.player.MainActivity

/** The player's page. It outlives the activity, so music plays on when the app leaves the screen. */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor")
class Page(private val app: App) {
    private val context = MutableContextWrapper(app)
    private val origin = app.core.origin
    private var reply: JavaScriptReplyProxy? = null
    private val operations = Operations(app, this)
    val worker = Worker(app, this)
    val accounts = Accounts(app)

    /** Set while the activity is on screen. */
    var activity: MainActivity? = null
        private set
    var insets = ""
        set(value) {
            field = value
            if (value.isNotEmpty()) view.evaluateJavascript(value, null)
        }

    val view = object : WebView(context) {
        // A page Android considers hidden gets slow timers, and the player needs them between songs.
        // The page itself is told through the "visible" event and stops everything that only moves pictures.
        override fun onWindowVisibilityChanged(visibility: Int) = super.onWindowVisibilityChanged(View.VISIBLE)
    }

    init {
        check(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) { OLD_WEBVIEW }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        CookieManager.getInstance().setCookie("$origin/", "nuvo=${app.core.pageKey}; Path=/; HttpOnly; SameSite=Strict")
        view.setBackgroundColor(Color.parseColor("#0B0C0A"))
        view.isVerticalScrollBarEnabled = false
        view.overScrollMode = View.OVER_SCROLL_NEVER
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = false
            setSupportZoom(false)
            textZoom = 100
            cacheMode = WebSettings.LOAD_DEFAULT
            userAgentString = browserAgent(userAgentString)
        }
        view.webViewClient = Client()
        view.webChromeClient = Chrome()
        WebViewCompat.addWebMessageListener(view, "nuvoNative", setOf(origin)) { _, message, _, isMainFrame, proxy ->
            if (!isMainFrame) return@addWebMessageListener
            reply = proxy
            message.data?.let { operations.handle(JSONObject(it)) { answer -> proxy.postMessage(answer.toString()) } }
        }
        restoreStorage()
        app.proxy.applyToPages()
        view.loadUrl("$origin/")
    }

    fun openLink(raw: String) = operations.openLink(raw)

    fun emit(event: String, payload: Any? = null) {
        app.main.post { reply?.postMessage(JSONObject().put("event", event).put("payload", payload ?: JSONObject.NULL).toString()) }
    }

    fun attach(to: MainActivity) {
        activity = to
        context.baseContext = to
        (view.parent as? ViewGroup)?.removeView(view)
        to.show(view)
    }

    fun detach(from: MainActivity) {
        if (activity !== from) return
        // its window and its page belong to the activity that is going away
        accounts.closeAll()
        (view.parent as? ViewGroup)?.removeView(view)
        activity = null
        context.baseContext = app
    }

    fun destroy() {
        worker.close()
        accounts.closeAll()
        (view.parent as? ViewGroup)?.removeView(view)
        view.destroy()
    }

    /** A new port is a new origin with empty storage; the last copy of the settings moves over. */
    private fun restoreStorage() {
        val copy = File(app.filesDir, STORAGE_COPY)
        if (app.core.wantedPort == 0 || app.core.wantedPort == app.core.port || !copy.exists()) return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
        val script = "if(!localStorage.length){const kept=${copy.readText()};for(const key in kept)localStorage.setItem(key,kept[key])}"
        WebViewCompat.addDocumentStartJavaScript(view, script, setOf(origin))
    }

    private inner class Client : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url
            if (request.method != "GET" || "${url.scheme}://${url.authority}" != origin) return null
            val path = url.path.orEmpty()
            if (SERVED.any(path::startsWith)) return null
            return asset(if (path == "/") "index.html" else path.removePrefix("/"))
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.toString().startsWith("$origin/")) return false
            openOutside(request.url)
            return true
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (insets.isNotEmpty()) view.evaluateJavascript(insets, null)
        }

        override fun onReceivedHttpAuthRequest(view: WebView, handler: HttpAuthHandler, host: String, realm: String) = app.proxy.answer(handler, host)

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            Log.w(TAG, "the page's process ended, crashed=${detail.didCrash()}")
            val shown = activity
            app.forgetPage()
            shown?.recreate()
            return true
        }
    }

    private inner class Chrome : WebChromeClient() {
        /** Without one Android paints a grey play button over every video that is not running yet, the user's background too. */
        private val noPoster by lazy { Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888) }

        override fun getDefaultVideoPoster(): Bitmap = noPoster

        override fun onConsoleMessage(message: ConsoleMessage): Boolean {
            if (BuildConfig.DEBUG || message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                Log.println(if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.ERROR else Log.INFO, TAG, message.message())
            }
            return true
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            val microphone = arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
            if (request.origin.toString().trimEnd('/') != origin || !request.resources.contentEquals(microphone)) return request.deny()
            val shown = activity ?: return request.deny()
            shown.askFor(android.Manifest.permission.RECORD_AUDIO) { granted -> if (granted) request.grant(microphone) else request.deny() }
        }

        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            val shown = activity ?: return false
            shown.pickFiles(params.acceptTypes.toList(), params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) { picked ->
                callback.onReceiveValue(picked.toTypedArray().takeIf { it.isNotEmpty() })
            }
            return true
        }
    }

    /** A short answer to the finger. The phone's own setting for touch feedback decides whether it is felt. */
    fun touchFeel(kind: String) {
        view.performHapticFeedback(
            when (kind) {
                "tick" -> HapticFeedbackConstants.CLOCK_TICK
                "done" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.LONG_PRESS
                else -> HapticFeedbackConstants.VIRTUAL_KEY
            },
        )
    }

    fun openOutside(url: Uri) {
        if (url.scheme != "https" && url.scheme != "http") return
        val intent = android.content.Intent(android.content.Intent.ACTION_VIEW, url).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { app.startActivity(intent) }.onFailure { Log.w(TAG, "no app opens links") }
    }

    private fun asset(path: String): WebResourceResponse {
        val type = TYPES[path.substringAfterLast('.')] ?: "application/octet-stream"
        val headers = mapOf(
            // file names carry a hash, the page itself does not
            "Cache-Control" to if (path == "index.html") "no-store" else "public, max-age=31536000, immutable",
            "X-Content-Type-Options" to "nosniff",
        )
        return try {
            WebResourceResponse(type, if (type.startsWith("text/")) "utf-8" else null, 200, "OK", headers, app.assets.open("www/$path"))
        } catch (_: FileNotFoundException) {
            WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), "".byteInputStream())
        }
    }

    companion object {
        const val TAG = "nuvo-page"
        const val OLD_WEBVIEW = "old-webview"
        const val STORAGE_COPY = "page-storage.json"

        /** Answered by the Rust server; everything else on this origin is the app's own files. */
        private val SERVED = listOf("/v1/", "/x/", "/shell/", "/health", "/wallpaper/", "/scene-media/", "/fonts/")
        private val TYPES = mapOf(
            "html" to "text/html",
            "js" to "text/javascript",
            "mjs" to "text/javascript",
            "css" to "text/css",
            "json" to "application/json",
            "svg" to "image/svg+xml",
            "png" to "image/png",
            "webp" to "image/webp",
            "jpg" to "image/jpeg",
            "avif" to "image/avif",
            "ico" to "image/x-icon",
            "woff2" to "font/woff2",
            "ttf" to "font/ttf",
            "wasm" to "application/wasm",
            "mp3" to "audio/mpeg",
            "ogg" to "audio/ogg",
            "wav" to "audio/wav",
            "mp4" to "video/mp4",
            "webm" to "video/webm",
        )

        /** Chrome's own name without the WebView marks, as a computer: phone pages of YouTube live on another host. */
        fun browserAgent(webView: String): String {
            val chrome = Regex("Chrome/(\\d+)").find(webView)?.groupValues?.get(1) ?: "140"
            return "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$chrome.0.0.0 Safari/537.36"
        }
    }
}
