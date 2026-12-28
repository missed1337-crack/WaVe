package quest.nuvo.player.core

import android.content.Context
import android.net.ConnectivityManager
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.webkit.HttpAuthHandler
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.URI
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject
import quest.nuvo.player.app

/** The same three modes as on the desktop. The password is sealed by the phone's key store and never goes back to the page. */
class ProxySettings(private val context: Context, private val core: Core) {
    private val prefs = context.getSharedPreferences("proxy", Context.MODE_PRIVATE)

    /** What the core and both pages use now, with its login. */
    @Volatile
    private var inForce: String? = null

    /** The core's loopback door to a SOCKS proxy with a login, which WebView cannot open itself. */
    @Volatile
    private var bridge: String? = null

    private var overridden = false

    fun view(): JSONObject = JSONObject()
        .put("mode", mode)
        .put("url", prefs.getString("url", null))
        .put("username", prefs.getString("username", null))
        .put("hasPassword", prefs.contains("password"))
        .put("passwordStorable", true)
        .put("inForce", inForce?.replace(LOGIN, "//") ?: JSONObject.NULL)

    private val mode get() = prefs.getString("mode", "system")!!

    fun set(wanted: JSONObject): JSONObject {
        val mode = wanted.optString("mode")
        if (mode !in setOf("system", "none", "manual")) return refused("mode")
        val edit = prefs.edit().putString("mode", mode)
        if (mode == "manual") {
            val url = wanted.optString("url").trim()
            if (!isUsable(url)) return refused("url")
            edit.putString("url", url)
            val username = wanted.optString("username").trim().take(256)
            if (username.isEmpty()) edit.remove("username").remove("password") else edit.putString("username", username)
            if (username.isNotEmpty() && wanted.has("password")) {
                val password = wanted.optString("password")
                if (password.isEmpty()) edit.remove("password") else edit.putString("password", seal(password))
            }
        }
        edit.commit()
        apply()
        context.app.main.post(::applyToPages)
        return JSONObject().put("ok", true)
    }

    /** Tells the core first: it answers the bridge the pages may need. The pages follow with [applyToPages]. */
    fun apply() {
        val url = when (mode) {
            "manual" -> prefs.getString("url", null)?.let(::withLogin)
            "none" -> null
            else -> systemProxy()
        }
        inForce = url
        val answer = core.call("POST", "/shell/proxy", JSONObject().put("proxyUrl", url ?: JSONObject.NULL).toString())
        bridge = if (answer.ok) JSONObject(answer.text).optString("bridgeUrl").ifEmpty { null }.takeIf { it != "null" } else null
    }

    private fun pagesProxy() = if (inForce?.startsWith("socks") == true) bridge ?: inForce else inForce

    /**
     * Main thread only, and only once a WebView exists: before that WebView's engine may not run yet and
     * refuses with "Must be started before we block!".
     */
    fun applyToPages() {
        // an override lives as long as the process: with none set there is nothing to clear
        if (mode == "system" && !overridden) return
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)) return
        val controller = ProxyController.getInstance()
        val url = pagesProxy()
        overridden = mode != "system"
        if (!overridden) return controller.clearProxyOverride(Runnable::run) {}
        val config = ProxyConfig.Builder()
        if (url == null) config.addDirect() else config.addProxyRule(url.replace(LOGIN, "//").replace("socks5h:", "socks5:"))
        controller.setProxyOverride(config.build(), Runnable::run) {}
    }

    /** Only our proxy gets the login, never a site that asks for one. */
    fun answer(handler: HttpAuthHandler, host: String) {
        val url = pagesProxy()?.let(::URI)
        val login = url?.rawUserInfo?.split(":", limit = 2)
        if (login == null || host != "${url.host}:${url.port}" && host != url.host) return handler.cancel()
        handler.proceed(Uri.decode(login[0]), Uri.decode(login.getOrElse(1) { "" }))
    }

    fun forDownload(): Proxy {
        val url = pagesProxy()?.let(::URI) ?: return Proxy.NO_PROXY
        val type = if (url.scheme.startsWith("socks")) Proxy.Type.SOCKS else Proxy.Type.HTTP
        return Proxy(type, InetSocketAddress.createUnresolved(url.host, url.port))
    }

    private fun systemProxy(): String? {
        val found = context.getSystemService(ConnectivityManager::class.java).defaultProxy ?: return null
        return if (found.host.isNullOrEmpty() || found.port <= 0) null else "http://${found.host}:${found.port}"
    }

    private fun withLogin(url: String): String {
        val username = prefs.getString("username", null) ?: return url
        val password = prefs.getString("password", null)?.let(::unseal)
        return url.replaceFirst("://", "://${Uri.encode(username)}${password?.let { ":${Uri.encode(it)}" } ?: ""}@")
    }

    private fun isUsable(text: String) = try {
        val url = URI(text)
        url.scheme in setOf("http", "https", "socks5", "socks5h") && url.userInfo == null && !url.host.isNullOrEmpty() && url.port in 1..65535
    } catch (_: Exception) {
        false
    }

    private fun refused(why: String) = JSONObject().put("ok", false).put("error", why)

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply { init(spec) }.generateKey()
    }

    private fun seal(text: String): String {
        val cipher = Cipher.getInstance(SEAL).apply { init(Cipher.ENCRYPT_MODE, key()) }
        return Base64.encodeToString(cipher.iv + cipher.doFinal(text.toByteArray()), Base64.NO_WRAP)
    }

    private fun unseal(text: String): String? = try {
        val bytes = Base64.decode(text, Base64.NO_WRAP)
        val cipher = Cipher.getInstance(SEAL).apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, 12)) }
        String(cipher.doFinal(bytes, 12, bytes.size - 12))
    } catch (_: Exception) {
        null
    }

    private companion object {
        val LOGIN = Regex("//[^/@]*@")
        const val ALIAS = "nuvo-proxy"
        const val SEAL = "AES/GCM/NoPadding"
    }
}
