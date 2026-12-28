package quest.nuvo.player.core

import android.content.Context
import android.os.Environment
import android.os.SystemClock
import android.system.Os
import android.util.Base64
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.Proxy
import java.net.URL
import java.security.SecureRandom
import org.json.JSONObject

/** The Rust core inside this process and the loopback server in front of it. */
class Core(private val context: Context) {
    private val prefs = context.getSharedPreferences("nuvo", Context.MODE_PRIVATE)
    private val nativeKey = secret()
    val pageKey = secret()

    /** The port of the last run; the page's storage belongs to it. */
    val wantedPort = prefs.getInt("port", 0)

    @Volatile
    var port = 0
        private set
    val origin get() = "http://127.0.0.1:$port"

    class Answer(val status: Int, val body: ByteArray) {
        val ok get() = status in 200..299
        val text get() = body.toString(Charsets.UTF_8)
    }

    /** Blocks until the library is open. */
    @Synchronized
    fun start() {
        if (port != 0) return
        // Android gives a native process no folder for temporary files
        Os.setenv("TMPDIR", context.cacheDir.path, true)
        val options = JSONObject()
            .put("root", File(context.filesDir, "core").path)
            .put("tools", Tools.prepare(context).path)
            .put("movies", File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "WaVe").path)
            .put("token", secret())
            .put("pageKey", pageKey)
            .put("nativeKey", nativeKey)
            .put("port", wantedPort)
        val started = Native.start(context, options.toString())
        if (started <= 0) throw IOException(Native.failure())
        port = started
        val deadline = SystemClock.elapsedRealtime() + START_LIMIT_MS
        while (!isReady()) {
            if (SystemClock.elapsedRealtime() > deadline) {
                port = 0
                throw IOException(Native.failure().ifEmpty { "the core did not answer" })
            }
            SystemClock.sleep(25)
        }
        prefs.edit().putInt("port", started).apply()
    }

    private fun isReady() = try {
        JSONObject(call("GET", "/health").text).optString("status") == "ok"
    } catch (_: Exception) {
        false
    }

    /** The app's own call: unlike the page it may use the file routes. */
    fun call(method: String, path: String, body: String? = null): Answer = open(method, path, body).use { it.answer() }

    fun open(method: String, path: String, body: String? = null, headers: Map<String, String> = emptyMap()): Reply {
        val connection = URL(origin + path).openConnection(Proxy.NO_PROXY) as HttpURLConnection
        connection.requestMethod = method
        connection.connectTimeout = 5_000
        connection.readTimeout = 120_000
        connection.instanceFollowRedirects = false
        headers.forEach(connection::setRequestProperty)
        connection.setRequestProperty("X-Nuvo-Native", nativeKey)
        if (body != null) {
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(body.toByteArray()) }
        }
        return Reply(connection)
    }

    class Reply(val connection: HttpURLConnection) : AutoCloseable {
        val status = connection.responseCode
        val stream: InputStream? get() = if (status >= 400) connection.errorStream else connection.inputStream

        fun answer() = Answer(status, stream?.use(InputStream::readBytes) ?: ByteArray(0))

        override fun close() = connection.disconnect()
    }

    private companion object {
        const val START_LIMIT_MS = 30_000L

        fun secret(): String {
            val bytes = ByteArray(32).also(SecureRandom()::nextBytes)
            return Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
        }
    }
}
