package app.wave.player.web

import android.annotation.SuppressLint
import android.app.Dialog
import android.graphics.Color
import android.net.Uri
import android.util.Log
import android.view.Gravity
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.HttpAuthHandler
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject
import org.json.JSONTokener
import app.wave.player.App
import app.wave.player.MainActivity
import app.wave.player.R

/**
 * The service's own sign-in page over the player, then the same page out of sight reading the lists it is asked for.
 * electron/accounts is the desktop's version. The page reaches nothing of WaVe: only this class runs a script in it.
 */
class Accounts(private val app: App) {
    private val opened = mutableMapOf<String, Opened>()
    private val script by lazy { app.assets.open("worker/accounts.js").use { it.readBytes().decodeToString() } }

    /** Answers "signed-in", or "closed" when the user shut the page. */
    fun open(service: String, activity: MainActivity?, answer: (String) -> Unit) {
        val site = SITES[service] ?: throw IllegalArgumentException("unknown service")
        opened[service]?.let { return it.waitFor(answer) }
        val shown = activity ?: return answer("closed")
        opened[service] = Opened(service, site, shown).also { it.waitFor(answer) }
    }

    fun call(service: String, path: String, params: JSONObject, answer: (JSONObject) -> Unit) {
        val page = opened[service] ?: return answer(refusal("signed-out"))
        page.call(path, params) { first ->
            // VK's phone page may not be let into the music that its computer page reads
            if (first.optBoolean("ok") || !page.mayTryComputerPage(first.optString("error"))) return@call answer(first)
            page.openComputerPage { opened -> if (opened) page.call(path, params, answer) else answer(first) }
        }
    }

    fun close(service: String) {
        opened.remove(service)?.destroy()
    }

    /** The WebViews of the app share one cookie store, so only this service's cookies go. */
    fun forget(service: String) {
        close(service)
        val site = SITES[service] ?: return
        val cookies = CookieManager.getInstance()
        for (host in site.cookieHosts) {
            val names = cookies.getCookie("https://$host/").orEmpty().split(";").map { it.substringBefore("=").trim() }.filter(String::isNotEmpty)
            val root = host.split(".").takeLast(2).joinToString(".")
            for (name in names) for (domain in listOf("", "; Domain=$host", "; Domain=.$root")) {
                cookies.setCookie("https://$host/", "$name=; Path=/$domain; Max-Age=0; Secure")
            }
            WebStorage.getInstance().deleteOrigin("https://$host")
        }
        cookies.flush()
    }

    fun closeAll() = opened.keys.toList().forEach(::close)

    private fun refusal(code: String) = JSONObject().put("ok", false).put("error", code)

    @SuppressLint("SetJavaScriptEnabled")
    private inner class Opened(private val service: String, private val site: Site, activity: MainActivity) {
        private val view = WebView(activity)
        private val dialog = Dialog(activity, android.R.style.Theme_Material_NoActionBar)
        private val address = TextView(activity)
        private val waiting = mutableListOf<(String) -> Unit>()
        private var nextCall = 0
        private val calls = mutableMapOf<Int, (JSONObject) -> Unit>()
        private var ready = false
        private var computerPage = false
        private var gone = false
        private val openedAt = System.currentTimeMillis()
        private val kept = site.cookieHosts.any(::hasSignIn)
        private val quietMs = if (kept) QUIET_MS else 0

        init {
            view.settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                // the phone's browser name without the WebView marks: sites hide their sign-in from an embedded page
                userAgentString = userAgentString.replace("; wv", "").replace(Regex(" Version/\\S+"), "")
            }
            CookieManager.getInstance().setAcceptThirdPartyCookies(view, true)
            view.webViewClient = Client()
            view.webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) = request.deny()
            }
            buildDialog(activity)
            view.loadUrl(if (kept) site.home ?: site.start else site.start)
            look()
        }

        /** Yandex gives a guest the same cookie with a mark in it. */
        private fun hasSignIn(host: String) = CookieManager.getInstance().getCookie("https://$host/").orEmpty().split(";").any {
            it.substringBefore("=").trim() == site.cookie && it.substringAfter("=", "").trim().let { value -> value.isNotEmpty() && !value.startsWith("noauth") }
        }

        private fun buildDialog(activity: MainActivity) {
            val density = activity.resources.displayMetrics.density
            fun px(value: Int) = (value * density).toInt()
            val shut = TextView(activity).apply {
                text = activity.getString(R.string.close)
                textSize = 16f
                setTextColor(Color.WHITE)
                setPadding(px(20), px(14), px(20), px(14))
                setOnClickListener { dialog.cancel() }
            }
            address.apply {
                textSize = 15f
                setTextColor(Color.LTGRAY)
                setPadding(px(20), 0, 0, 0)
                isSingleLine = true
            }
            val bar = LinearLayout(activity).apply {
                gravity = Gravity.CENTER_VERTICAL
                addView(address, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
                addView(shut)
            }
            val column = LinearLayout(activity).apply {
                orientation = LinearLayout.VERTICAL
                setBackgroundColor(Color.parseColor("#0B0C0A"))
                addView(bar, MATCH_PARENT, WRAP_CONTENT)
                addView(view, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
            }
            ViewCompat.setOnApplyWindowInsetsListener(column) { box, insets ->
                val sides = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
                box.setPadding(sides.left, sides.top, sides.right, sides.bottom)
                WindowInsetsCompat.CONSUMED
            }
            dialog.setContentView(column)
            dialog.window?.apply {
                setLayout(MATCH_PARENT, MATCH_PARENT)
                @Suppress("DEPRECATION")
                setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
            }
            // back goes through the page's own steps first, as in a browser
            dialog.setOnKeyListener { _, key, event ->
                val back = key == android.view.KeyEvent.KEYCODE_BACK && view.canGoBack()
                if (back && event.action == android.view.KeyEvent.ACTION_UP) view.goBack()
                back
            }
            dialog.setOnCancelListener { if (!ready) close(service) }
        }

        fun waitFor(answer: (String) -> Unit) {
            if (ready) answer("signed-in") else waiting += answer
        }

        private fun onSite() = Uri.parse(view.url.orEmpty()).let { it.scheme == "https" && it.host in site.pages }

        private fun look() {
            if (gone || ready) return
            if (System.currentTimeMillis() - openedAt >= quietMs && !dialog.isShowing) show()
            if (!onSite()) return again()
            view.evaluateJavascript("$script.signedIn(${JSONObject.quote(service)})") { value ->
                if (gone || ready) return@evaluateJavascript
                if (value != "true") return@evaluateJavascript again()
                ready = true
                CookieManager.getInstance().flush()
                dialog.dismiss()
                waiting.toList().also { waiting.clear() }.forEach { it("signed-in") }
            }
        }

        private fun again() {
            app.main.postDelayed(::look, POLL_MS)
        }

        private fun show() = runCatching { dialog.show() }.onFailure {
            Log.w(Page.TAG, "the sign-in page was not shown", it)
            close(service)
        }

        /** evaluateJavascript cannot wait for a promise: the answer is left on the page and collected from there. */
        fun call(path: String, params: JSONObject, answer: (JSONObject) -> Unit) {
            if (!ready || !onSite()) return answer(refusal("signed-out"))
            val id = ++nextCall
            calls[id] = answer
            val arguments = listOf(service, path).joinToString(",", transform = JSONObject::quote)
            view.evaluateJavascript("window.nuvoAnswers=window.nuvoAnswers||{};$script.call($arguments,$params).then((text)=>{window.nuvoAnswers[$id]=text});0", null)
            collect(id, System.currentTimeMillis() + CALL_TIMEOUT_MS)
        }

        fun mayTryComputerPage(error: String) = !computerPage && site.computer != null && error.startsWith("vk:") && error !in PASSING

        fun openComputerPage(answer: (Boolean) -> Unit) {
            computerPage = true
            view.settings.userAgentString = Page.browserAgent(view.settings.userAgentString)
            view.loadUrl(site.computer!!)
            val until = System.currentTimeMillis() + COMPUTER_MS
            fun check() {
                if (gone) return answer(false)
                if (System.currentTimeMillis() > until) return answer(false)
                view.evaluateJavascript("!location.hostname.startsWith('m.')&&$script.signedIn(${JSONObject.quote(service)})") { value ->
                    if (value == "true") answer(true) else app.main.postDelayed(::check, POLL_MS)
                }
            }
            app.main.postDelayed(::check, POLL_MS)
        }

        private fun collect(id: Int, until: Long) {
            if (id !in calls) return
            if (System.currentTimeMillis() > until) return finish(id, refusal("timeout"))
            view.evaluateJavascript("(()=>{const all=window.nuvoAnswers||{};const text=all[$id];delete all[$id];return text===undefined?null:text})()") { value ->
                val text = JSONTokener(value ?: "null").nextValue() as? String
                if (text == null) app.main.postDelayed({ collect(id, until) }, COLLECT_MS)
                else finish(id, runCatching { JSONObject(text) }.getOrElse { refusal("network") })
            }
        }

        private fun finish(id: Int, value: JSONObject) {
            calls.remove(id)?.invoke(value)
        }

        fun destroy() {
            if (gone) return
            gone = true
            runCatching { dialog.dismiss() }
            waiting.toList().also { waiting.clear() }.forEach { it("closed") }
            calls.keys.toList().forEach { finish(it, refusal("signed-out")) }
            (view.parent as? ViewGroup)?.removeView(view)
            view.destroy()
        }

        private inner class Client : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = request.url.scheme != "https"

            override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
                address.text = Uri.parse(url).host.orEmpty()
            }

            override fun onReceivedHttpAuthRequest(view: WebView, handler: HttpAuthHandler, host: String, realm: String) = app.proxy.answer(handler, host)

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                close(service)
                return true
            }
        }
    }

    /** `home` is where a kept sign-in is looked at, if not on the sign-in page. */
    private class Site(
        val start: String,
        val computer: String?,
        val cookie: String,
        val pages: Set<String>,
        val cookieHosts: List<String>,
        val home: String? = null,
    )

    private companion object {
        const val POLL_MS = 700L
        const val QUIET_MS = 9_000
        const val COLLECT_MS = 120L
        const val COMPUTER_MS = 20_000L
        /** Too many calls, and a check that the person is no robot: another page changes neither. */
        val PASSING = setOf("vk:6", "vk:14")
        const val CALL_TIMEOUT_MS = 30_000L
        val YANDEX_ENDS = listOf("ru", "by", "kz", "uz", "com")
        val SITES = mapOf(
            "yandex" to Site(
                "https://passport.yandex.ru/auth?origin=music_web&retpath=https%3A%2F%2Fmusic.yandex.ru%2F",
                null,
                "Session_id",
                YANDEX_ENDS.map { "music.yandex.$it" }.toSet(),
                YANDEX_ENDS.flatMap { listOf("yandex.$it", "music.yandex.$it", "passport.yandex.$it") } + listOf("sso.passport.yandex.ru", "ya.ru", "sso.ya.ru"),
                home = "https://music.yandex.ru/",
            ),
            "vk" to Site(
                "https://m.vk.com/",
                "https://vk.com/",
                "remixsid",
                setOf("vk.com", "www.vk.com", "m.vk.com", "vk.ru", "www.vk.ru", "m.vk.ru"),
                listOf("vk.com", "m.vk.com", "login.vk.com", "id.vk.com", "vk.ru", "m.vk.ru", "login.vk.ru", "id.vk.ru"),
            ),
            "soundcloud" to Site(
                "https://m.soundcloud.com/signin",
                null,
                "oauth_token",
                setOf("soundcloud.com", "m.soundcloud.com"),
                listOf("soundcloud.com", "m.soundcloud.com", "secure.soundcloud.com"),
            ),
        )
    }
}
