package com.medcast.nativebroadcast

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.pedro.common.ConnectChecker
import com.pedro.encoder.input.sources.audio.MicrophoneSource
import com.pedro.encoder.input.sources.video.NoVideoSource
import com.pedro.encoder.input.sources.video.ScreenSource
import com.pedro.library.generic.GenericStream

class ScreenStreamService : Service(), ConnectChecker {
    companion object {
        const val ACTION_START = "com.medcast.nativebroadcast.START"
        const val ACTION_STOP = "com.medcast.nativebroadcast.STOP"
        const val EXTRA_RESULT_CODE = "resultCode"
        const val EXTRA_RESULT_DATA = "resultData"
        const val EXTRA_ENDPOINT = "endpoint"
        private const val CHANNEL = "medcast_live_stream"
        private const val NOTIFICATION_ID = 7401
    }

    private var stream: GenericStream? = null
    private var projection: MediaProjection? = null

    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= 26) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(CHANNEL, "MED CAST Live", NotificationManager.IMPORTANCE_LOW)
            )
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> stopStreaming()
            ACTION_START -> begin(intent)
        }
        return START_NOT_STICKY
    }

    private fun notification(message: String): Notification =
        NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.presence_video_online)
            .setContentTitle("MED CAST")
            .setContentText(message)
            .setOngoing(true)
            .build()

    private fun begin(intent: Intent) {
        val endpoint = intent.getStringExtra(EXTRA_ENDPOINT)?.trim().orEmpty()
        val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, 0)
        val data = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
                   else @Suppress("DEPRECATION") (intent.getParcelableExtra(EXTRA_RESULT_DATA) as? Intent)
        if ((!endpoint.startsWith("rtmp://") && !endpoint.startsWith("rtmps://")) || data == null) {
            stopSelf()
            return
        }
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, notification("تهيئة مشاركة الشاشة…"), android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION or android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            } else startForeground(NOTIFICATION_ID, notification("تهيئة مشاركة الشاشة…"))
            val manager = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            projection = manager.getMediaProjection(resultCode, data)
            val mediaProjection = projection ?: error("تعذر الحصول على إذن مشاركة الشاشة")
            val encoder = GenericStream(this, this, NoVideoSource(), MicrophoneSource())
            stream = encoder
            val ready = encoder.prepareVideo(720, 1280, 2_000_000, rotation = 0) &&
                encoder.prepareAudio(44100, true, 128_000, echoCanceler = true, noiseSuppressor = true)
            check(ready) { "الجهاز لم يتمكن من تجهيز ترميز الصوت والصورة" }
            encoder.getGlInterface().setForceRender(true, 20)
            encoder.changeVideoSource(ScreenSource(applicationContext, mediaProjection))
            encoder.startStream(endpoint)
        } catch (error: Exception) {
            stopStreaming()
            android.util.Log.e("MEDCAST_STREAM", "Unable to start stream", error)
        }
    }

    private fun stopStreaming() {
        stream?.let { if (it.isStreaming) it.stopStream(); it.release() }
        stream = null
        projection?.stop()
        projection = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() { stopStreaming(); super.onDestroy() }
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onConnectionStarted(url: String) { }
    override fun onConnectionSuccess() { android.util.Log.i("MEDCAST_STREAM", "RTMP connected") }
    override fun onNewBitrate(bitrate: Long) { }
    override fun onConnectionFailed(reason: String) { android.util.Log.e("MEDCAST_STREAM", reason); stopStreaming() }
    override fun onDisconnect() { }
    override fun onAuthError() { stopStreaming() }
    override fun onAuthSuccess() { }
}
