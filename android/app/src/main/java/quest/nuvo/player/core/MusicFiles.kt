package quest.nuvo.player.core

import android.Manifest
import android.content.Context
import android.content.Intent
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import java.io.File
import java.io.IOException
import org.json.JSONObject
import quest.nuvo.player.app

/** The user's own music: the core reads it by path, Android's pickers answer with addresses. */
class MusicFiles(private val context: Context) {
    private val core get() = context.app.core
    private val saved = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "WaVe")

    /** A picked folder as a path; only folders of the phone's own storage and memory cards have one. */
    fun folderOf(tree: Uri): File? {
        if (tree.authority != "com.android.externalstorage.documents") return null
        return pathOf(DocumentsContract.getTreeDocumentId(tree))
    }

    private fun pathOf(documentId: String): File? {
        val (volume, path) = documentId.split(":", limit = 2).takeIf { it.size == 2 } ?: return null
        val root = if (volume == "primary") Environment.getExternalStorageDirectory() else File("/storage/$volume")
        return File(root, path).takeIf { ".." !in path.split("/") && it.exists() }
    }

    fun addRoot(path: String): JSONObject {
        val answer = core.call("POST", "/v1/fs/local/roots", JSONObject().put("path", path).toString())
        return if (answer.status == 202) JSONObject().put("root", JSONObject(answer.text)) else errorOf(answer)
    }

    fun addFiles(picked: List<Uri>): JSONObject {
        var added = 0
        var error: JSONObject? = null
        for (uri in picked) {
            val result = runCatching { addRoot((fileOf(uri) ?: keepCopy(uri)).path) }.getOrElse { JSONObject().put("error", "a file could not be read") }
            if (result.has("root")) added += 1 else error = error ?: result
        }
        return if (added > 0) JSONObject().put("added", added) else error!!
    }

    private fun fileOf(uri: Uri): File? {
        if (DocumentsContract.isDocumentUri(context, uri)) {
            val id = DocumentsContract.getDocumentId(uri)
            if (uri.authority == "com.android.externalstorage.documents") return pathOf(id)?.takeIf(File::canRead)
            if (uri.authority == "com.android.providers.media.documents") {
                val row = id.substringAfter(':').toLongOrNull() ?: return null
                return dataOf(Uri.withAppendedPath(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, row.toString()))
            }
        }
        return dataOf(uri)
    }

    private fun dataOf(uri: Uri): File? = runCatching {
        @Suppress("DEPRECATION")
        context.contentResolver.query(uri, arrayOf(MediaStore.MediaColumns.DATA), null, null, null)?.use { row ->
            if (row.moveToFirst()) row.getString(0)?.let(::File)?.takeIf(File::canRead) else null
        }
    }.getOrNull()

    /** A song from a cloud disk or another app has no path here, so the player keeps its own copy. */
    private fun keepCopy(uri: Uri): File {
        val name = context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
        val dir = File(context.getExternalFilesDir(null) ?: context.filesDir, "Added").apply { mkdirs() }
        val clean = (name ?: "song.mp3").replace(Regex("[\\p{Cntrl}/\\\\:*?\"<>|]"), "_").trimStart('.').takeLast(120)
        val target = generateSequence(0) { it + 1 }.map { File(dir, if (it == 0) clean else "$it $clean") }.first { !it.exists() }
        val source = context.contentResolver.openInputStream(uri) ?: throw IOException("the file did not open")
        source.use { input -> target.outputStream().use { input.copyTo(it) } }
        return target
    }

    /** `Music/WaVe` on the phone, where every player and file manager sees the songs. */
    fun export(request: JSONObject): JSONObject {
        if (!saved.exists() && !saved.mkdirs()) return JSONObject().put("error", "the folder Music/WaVe could not be made")
        val answer = core.call("POST", "/v1/fs/downloads", request.put("dir", saved.path).toString())
        val job = if (answer.status == 202) JSONObject(answer.text).optString("id") else ""
        return if (job.isNotEmpty()) JSONObject().put("jobId", job) else errorOf(answer)
    }

    class Document(val name: String, val route: String)

    fun document(request: JSONObject): Document? {
        val format = request.optString("format").takeIf { it in setOf("m3u8", "csv", "json") } ?: return null
        return when (request.optString("kind")) {
            "playlist" -> Document("${clean(request.optString("title"))}.$format", "/v1/fs/export/playlists/${Uri.encode(request.getString("id"))}?format=$format")
            "library" -> Document("WaVe library.$format", "/v1/fs/export/library?format=$format")
            "stats" -> {
                val (from, to) = request.optString("from") to request.optString("to")
                val range = if (DATE.matches(from) && DATE.matches(to)) "&from=$from&to=$to" else ""
                Document("WaVe listening.$format", "/v1/fs/export/stats?format=$format$range")
            }
            else -> null
        }
    }

    private fun clean(title: String) = title.replace(Regex("[\\p{Cntrl}/\\\\:*?\"<>|]"), "_").trim('.', ' ').take(120).ifEmpty { "WaVe" }

    fun write(target: Uri, bytes: ByteArray): Boolean {
        val out = context.contentResolver.openOutputStream(target, "wt") ?: throw IOException("the file did not open")
        out.use { it.write(bytes) }
        return true
    }

    fun errorOf(answer: Core.Answer): JSONObject {
        val message = runCatching { JSONObject(answer.text).optString("message") }.getOrDefault("")
        return JSONObject().put("error", message.ifEmpty { "nuvo-core answered ${answer.status}" })
    }

    fun announce(file: File) = MediaScannerConnection.scanFile(context, arrayOf(file.path), null, null)

    fun showTrack(trackId: String): Boolean {
        val answer = core.call("GET", "/v1/fs/local/tracks/${Uri.encode(trackId)}/path")
        if (!answer.ok) return false
        return showFolder(File(JSONObject(answer.text).getString("path")).parentFile ?: return false)
    }

    /** A clip opens in the video player, anything else in the file manager. */
    fun show(target: File): Boolean {
        if (target.extension != "mp4") return showFolder(if (target.isDirectory || target.path.isEmpty()) saved else target.parentFile ?: saved)
        val uri = runCatching { FileProvider.getUriForFile(context, "${context.packageName}.files", target) }.getOrNull() ?: return false
        val type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(target.extension)
        return open(Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
    }

    private fun showFolder(folder: File): Boolean {
        val root = Environment.getExternalStorageDirectory()
        if (!folder.startsWith(root)) return false
        val id = "primary:${folder.relativeTo(root).path}"
        val uri = DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", id)
        return open(Intent(Intent.ACTION_VIEW).setDataAndType(uri, DocumentsContract.Document.MIME_TYPE_DIR))
    }

    private fun open(intent: Intent) = runCatching { context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }.isSuccess

    companion object {
        private val DATE = Regex("\\d{4}-\\d{2}-\\d{2}")
        val PERMISSION = when {
            Build.VERSION.SDK_INT >= 33 -> Manifest.permission.READ_MEDIA_AUDIO
            Build.VERSION.SDK_INT >= 30 -> Manifest.permission.READ_EXTERNAL_STORAGE
            // one question covers both reading and writing here
            else -> Manifest.permission.WRITE_EXTERNAL_STORAGE
        }
    }
}
