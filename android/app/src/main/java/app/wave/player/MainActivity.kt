package app.wave.player

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject
import app.wave.player.web.Page

/** Shows the page and answers for it where Android wants an activity: pickers, permissions, the back gesture. */
class MainActivity : ComponentActivity() {
    private lateinit var root: FrameLayout
    private var onPermission: ((Boolean) -> Unit)? = null
    private var onFiles: ((List<Uri>) -> Unit)? = null
    private var onFolder: ((Uri?) -> Unit)? = null
    private var onCreated: ((Uri?) -> Unit)? = null

    private val permission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted -> onPermission.also { onPermission = null }?.invoke(granted) }
    private val file = registerForActivityResult(OpenFiles()) { picked -> onFiles.also { onFiles = null }?.invoke(picked) }
    private val folder = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { tree -> onFolder.also { onFolder = null }?.invoke(tree) }
    private val create = registerForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { target -> onCreated.also { onCreated = null }?.invoke(target) }

    private val network = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = changed(true)
        override fun onLost(network: Network) = changed(getSystemService(ConnectivityManager::class.java).activeNetwork != null)

        private fun changed(online: Boolean) {
            app.main.post {
                val page = app.page ?: return@post
                page.view.setNetworkAvailable(online)
                page.emit("network")
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        root = FrameLayout(this)
        setContentView(root)
        ViewCompat.setOnApplyWindowInsetsListener(root, ::onInsets)
        // the page closes its own sheets and pages first; at the bottom the app only steps aside and the music plays on
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val page = app.page ?: return finish()
                page.view.evaluateJavascript("window.nuvoBack?.()===true") { handled -> if (handled != "true") moveTaskToBack(true) }
            }
        })
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(network)
        open()
        if (savedInstanceState == null) handleLauncher(intent)
        handleLink(intent, savedInstanceState == null)
        if (Build.VERSION.SDK_INT >= 33 && savedInstanceState == null && !has(Manifest.permission.POST_NOTIFICATIONS)) askFor(Manifest.permission.POST_NOTIFICATIONS) {}
    }

    private fun open() = app.withPage { result ->
        if (isDestroyed) return@withPage
        result.onSuccess { it.attach(this) }.onFailure(::explain)
    }

    fun show(view: View) {
        root.removeAllViews()
        root.addView(view, MATCH_PARENT, MATCH_PARENT)
        root.requestApplyInsets()
    }

    private fun explain(error: Throwable) {
        Log.e("nuvo", "start failed", error)
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(64, 64, 64, 64)
        }
        val old = error.message == Page.OLD_WEBVIEW
        column.addView(TextView(this).apply {
            text = getString(R.string.start_failed)
            textSize = 20f
            setTextColor(Color.WHITE)
        })
        column.addView(TextView(this).apply {
            text = if (old) getString(R.string.old_webview) else error.message ?: error.toString()
            gravity = Gravity.CENTER
            setPadding(0, 24, 0, 40)
            setTextColor(Color.LTGRAY)
        })
        column.addView(Button(this).apply {
            text = getString(R.string.try_again)
            setOnClickListener { open() }
        }, WRAP_CONTENT, WRAP_CONTENT)
        show(column)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleLauncher(intent)
        handleLink(intent, true)
    }

    private fun handleLauncher(intent: Intent) {
        if (intent.action == Intent.ACTION_MAIN && intent.hasCategory(Intent.CATEGORY_LAUNCHER)) {
            app.page?.emit("launcher.home")
        }
    }

    private fun handleLink(intent: Intent?, fresh: Boolean) {
        val link = intent?.dataString?.takeIf { fresh && (it.startsWith("wave://") || it.startsWith("nuvo://")) } ?: return
        app.withPage { result -> result.onSuccess { it.openLink(link) } }
    }

    override fun onStart() {
        super.onStart()
        app.page?.let {
            if (it.activity !== this) it.attach(this)
            it.emit("visible", JSONObject().put("visible", true))
        }
    }

    override fun onStop() {
        app.page?.emit("visible", JSONObject().put("visible", false))
        app.page?.emit("storage.copy")
        super.onStop()
    }

    override fun onDestroy() {
        getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(network)
        app.page?.detach(this)
        super.onDestroy()
    }

    /** The page draws under the system bars and keeps its controls clear of them with these sizes. */
    private fun onInsets(view: View, insets: WindowInsetsCompat): WindowInsetsCompat {
        val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
        view.setPadding(0, 0, 0, keyboard)
        val density = resources.displayMetrics.density
        fun px(value: Int) = "${"%.1f".format(java.util.Locale.ROOT, value / density)}px"
        app.page?.insets = "{const s=document.documentElement.style;" +
            "s.setProperty('--sys-top','${px(bars.top)}');s.setProperty('--sys-bottom','${px(if (keyboard > 0) 0 else bars.bottom)}');" +
            "s.setProperty('--sys-left','${px(bars.left)}');s.setProperty('--sys-right','${px(bars.right)}');" +
            "document.documentElement.toggleAttribute('data-keyboard',${keyboard > 0})}"
        return WindowInsetsCompat.CONSUMED
    }

    private fun has(name: String) = checkSelfPermission(name) == PackageManager.PERMISSION_GRANTED

    fun askFor(name: String, answer: (Boolean) -> Unit) {
        if (has(name)) return answer(true)
        if (onPermission != null) return answer(false)
        onPermission = answer
        permission.launch(name)
    }

    fun pickFiles(accept: List<String>, several: Boolean, answer: (List<Uri>) -> Unit) {
        if (onFiles != null) return answer(emptyList())
        onFiles = answer
        val types = accept.flatMap { it.split(",") }.map(String::trim).filter { "/" in it }
        runCatching { file.launch(OpenFiles.Wanted(types, several)) }.onFailure {
            onFiles = null
            answer(emptyList())
        }
    }

    fun pickFolder(answer: (Uri?) -> Unit) {
        if (onFolder != null) return answer(null)
        onFolder = answer
        runCatching { folder.launch(null) }.onFailure {
            onFolder = null
            answer(null)
        }
    }

    fun createFile(name: String, answer: (Uri?) -> Unit) {
        if (onCreated != null) return answer(null)
        onCreated = answer
        runCatching { create.launch(name) }.onFailure {
            onCreated = null
            answer(null)
        }
    }
}
