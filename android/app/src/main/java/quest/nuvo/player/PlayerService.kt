package quest.nuvo.player

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import org.json.JSONObject

/**
 * Keeps the process awake while music plays and puts the player into the shade, on the lock screen and on headset buttons.
 * The page plays the sound; this service shows its state and passes commands back.
 *
 * It must not ask for audio focus: the WebView does that itself for the sound it plays, pauses for calls and other
 * players, and goes on after them. Focus has one holder, so a second request from here stops the page's own music.
 */
class PlayerService : Service() {
    private lateinit var session: MediaSession
    private lateinit var wake: PowerManager.WakeLock
    private var foreground = false
    private var shown = JSONObject()
    private var coverUrl = ""
    private var cover: Bitmap? = null
    private val main get() = app.main

    private val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()

    /** Headphones came off: the song must not go on out loud. */
    private val unplugged = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = command("pause")
    }

    /** A paused player gives the notification back after a while, so it can be swiped away. */
    private val rest = Runnable {
        if (!isPlaying()) {
            foreground = false
            stopForeground(STOP_FOREGROUND_DETACH)
        }
    }

    override fun onCreate() {
        super.onCreate()
        running = this
        wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nuvo:playback").apply { setReferenceCounted(false) }
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.playback), NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        session = MediaSession(this, "nuvo").apply {
            setPlaybackToLocal(attributes)
            setSessionActivity(Notices.openApp(this@PlayerService))
            setCallback(Controls())
        }
        registerReceiver(unplugged, IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY))
        latest?.let(::show)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // every start asked for in the background must reach the foreground at once
        toForeground()
        when (val action = intent?.action) {
            null -> Unit
            LIKE -> command(if (shown.optBoolean("liked")) "unlike" else "like")
            else -> command(action)
        }
        if (!isPlaying()) main.postDelayed(rest, REST_AFTER_MS)
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onTaskRemoved(rootIntent: Intent?) {
        if (!isPlaying()) quit(app)
    }

    override fun onDestroy() {
        running = null
        main.removeCallbacks(rest)
        unregisterReceiver(unplugged)
        if (wake.isHeld) wake.release()
        session.release()
        super.onDestroy()
    }

    private fun isPlaying() = shown.optString("status") in PLAYING

    private fun command(type: String, extra: JSONObject.() -> Unit = {}) {
        app.page?.emit("command", JSONObject().put("type", type).apply(extra))
    }

    private fun show(state: JSONObject) {
        val wasPlaying = isPlaying()
        shown = state
        if (state.isNull("trackId")) return stopSelf()
        val playing = isPlaying()
        if (playing) {
            main.removeCallbacks(rest)
            wake.acquire(WAKE_LIMIT_MS)
        } else {
            if (wake.isHeld) wake.release()
            if (wasPlaying) main.postDelayed(rest, REST_AFTER_MS)
        }
        session.isActive = true
        session.setPlaybackState(playback(state))
        loadCover(state.optString("coverUrl"))
        describe(state)
        notice()
    }

    private fun playback(state: JSONObject): PlaybackState {
        val status = when (state.optString("status")) {
            "playing" -> PlaybackState.STATE_PLAYING
            "loading", "buffering" -> PlaybackState.STATE_BUFFERING
            "paused" -> PlaybackState.STATE_PAUSED
            else -> PlaybackState.STATE_STOPPED
        }
        val age = (System.currentTimeMillis() - state.optLong("sampledAt")).coerceIn(0, 60_000)
        val liked = state.optBoolean("liked")
        return PlaybackState.Builder()
            .setState(status, state.optLong("positionMs"), if (status == PlaybackState.STATE_PLAYING) state.optDouble("rate", 1.0).toFloat() else 0f, SystemClock.elapsedRealtime() - age)
            .setActions(
                PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP or
                    PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO,
            )
            .addCustomAction(LIKE, getString(if (liked) R.string.unlike else R.string.like), if (liked) R.drawable.ic_liked else R.drawable.ic_like)
            .build()
    }

    private fun describe(state: JSONObject) {
        val data = MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_MEDIA_ID, state.optString("trackId"))
            .putString(MediaMetadata.METADATA_KEY_TITLE, state.optString("title"))
            .putString(MediaMetadata.METADATA_KEY_ARTIST, state.optString("artists"))
            .putString(MediaMetadata.METADATA_KEY_ALBUM, state.optString("album"))
            .putLong(MediaMetadata.METADATA_KEY_DURATION, state.optLong("durationMs"))
        cover?.let { data.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, it) }
        session.setMetadata(data.build())
    }

    /** Through the core: it keeps covers on disk, so the shade has them offline too. */
    private fun loadCover(url: String) {
        if (url == coverUrl) return
        coverUrl = url
        cover = null
        val origin = app.core.origin
        val path = when {
            url.startsWith("https://") -> "/v1/covers?src=${Uri.encode(url)}&size=512"
            url.startsWith("$origin/") -> url.removePrefix(origin)
            else -> return
        }
        app.background.execute {
            val picture = runCatching { app.core.call("GET", path).takeIf { it.ok }?.let { BitmapFactory.decodeByteArray(it.body, 0, it.body.size) } }
                .onFailure { Log.w("nuvo", "no cover for the shade", it) }
                .getOrNull() ?: return@execute
            main.post {
                if (url != coverUrl || running !== this) return@post
                cover = picture
                describe(shown)
                notice()
            }
        }
    }

    private fun button(icon: Int, title: Int, action: String): Notification.Action {
        val intent = Intent(this, PlayerService::class.java).setAction(action)
        val pending = PendingIntent.getForegroundService(this, action.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE)
        return Notification.Action.Builder(Icon.createWithResource(this, icon), getString(title), pending).build()
    }

    private fun build(): Notification {
        val playing = isPlaying()
        val liked = shown.optBoolean("liked")
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(shown.optString("title").ifEmpty { getString(R.string.app_name) })
            .setContentText(shown.optString("artists"))
            .setLargeIcon(cover)
            .setContentIntent(Notices.openApp(this))
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setShowWhen(false)
            .setOngoing(playing)
            .addAction(button(if (liked) R.drawable.ic_liked else R.drawable.ic_like, if (liked) R.string.unlike else R.string.like, LIKE))
            .addAction(button(R.drawable.ic_previous, R.string.previous, "previous"))
            .addAction(if (playing) button(R.drawable.ic_pause, R.string.pause, "pause") else button(R.drawable.ic_play, R.string.play, "play"))
            .addAction(button(R.drawable.ic_next, R.string.next, "next"))
            .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken).setShowActionsInCompactView(1, 2, 3))
            .build()
    }

    private fun toForeground() {
        val type = if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK else 0
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTICE_ID, build(), type) else startForeground(NOTICE_ID, build())
        foreground = true
    }

    private fun notice() {
        if (foreground || !isPlaying()) getSystemService(NotificationManager::class.java).notify(NOTICE_ID, build())
    }

    private inner class Controls : MediaSession.Callback() {
        override fun onPlay() = command("play")
        override fun onPause() = command("pause")
        override fun onStop() = command("pause")
        override fun onSkipToNext() = command("next")
        override fun onSkipToPrevious() = command("previous")
        override fun onSeekTo(positionMs: Long) = command("seek") { put("positionMs", positionMs) }
        override fun onCustomAction(action: String, extras: Bundle?) {
            if (action == LIKE) command(if (shown.optBoolean("liked")) "unlike" else "like")
        }
    }

    companion object {
        private const val CHANNEL = "playback"
        private const val NOTICE_ID = 1
        private const val LIKE = "like-toggle"
        private const val REST_AFTER_MS = 10 * 60_000L
        private const val WAKE_LIMIT_MS = 60 * 60_000L
        private const val QUIT_LIMIT_MS = 800L
        private val PLAYING = setOf("playing", "loading", "buffering")

        /** Main thread only. */
        private var running: PlayerService? = null
        private var latest: JSONObject? = null

        fun update(app: App, state: JSONObject) {
            latest = state
            val service = running
            if (service != null) {
                service.show(state)
                if (service.foreground || !service.isPlaying()) return
            } else if (state.optString("status") !in PLAYING) return
            runCatching { app.startForegroundService(Intent(app, PlayerService::class.java)) }
                .onFailure { Log.w("nuvo", "the player could not move to the foreground", it) }
        }

        private var quitting: (() -> Unit)? = null

        /** The page gets a moment to write down where the song stopped. */
        fun quit(app: App): Boolean {
            if (quitting != null) return true
            val finish = {
                if (quitting != null) {
                    quitting = null
                    app.page?.activity?.finishAndRemoveTask()
                    app.forgetPage()
                    app.stopService(Intent(app, PlayerService::class.java))
                }
            }
            quitting = finish
            app.page?.emit("beforeQuit", JSONObject().put("deadlineMs", QUIT_LIMIT_MS))
            app.main.postDelayed(finish, QUIT_LIMIT_MS)
            return true
        }

        fun quitReady(app: App) {
            quitting?.let { app.main.post(it) }
        }
    }
}
