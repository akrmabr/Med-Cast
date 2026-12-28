package com.medcast.nativebroadcast

import android.app.Activity
import android.media.projection.MediaProjectionManager
import android.os.Bundle
import android.content.Intent
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.view.ViewGroup
import android.Manifest
import android.content.pm.PackageManager
import androidx.core.app.ActivityCompat
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat

class MainActivity : ComponentActivity() {
    private lateinit var endpoint: EditText
    private lateinit var status: TextView
    private val capture = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val intent = Intent(this, ScreenStreamService::class.java).apply {
                action = ScreenStreamService.ACTION_START
                putExtra(ScreenStreamService.EXTRA_RESULT_CODE, result.resultCode)
                putExtra(ScreenStreamService.EXTRA_RESULT_DATA, result.data)
                putExtra(ScreenStreamService.EXTRA_ENDPOINT, endpoint.text.toString().trim())
            }
            ContextCompat.startForegroundService(this, intent)
            status.text = "تم طلب بدء البث. راقب إشعار MED CAST."
        } else status.text = "تم إلغاء مشاركة الشاشة."
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(28, 48, 28, 28)
        }
        val heading = TextView(this).apply { text = "MED CAST • بث شاشة الهاتف"; textSize = 22f }
        val hint = TextView(this).apply { text = "أدخل عنوان RTMP الذي توفره منصة البث. لا تشارك مفتاح البث مع أي شخص."; textSize = 14f }
        endpoint = EditText(this).apply {
            hint = "rtmp://server/app/stream-key"
            singleLine = true
        }
        val start = Button(this).apply {
            text = "مشاركة الشاشة وبدء البث"
            setOnClickListener {
                if (!endpoint.text.toString().trim().startsWith("rtmp://") && !endpoint.text.toString().trim().startsWith("rtmps://")) {
                    status.text = "أدخل عنوان RTMP صالحاً أولاً."
                    return@setOnClickListener
                }
                val manager = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), 410)
                    status.text = "اسمح باستخدام الميكروفون ثم اضغط بدء البث مرة أخرى."
                    return@setOnClickListener
                }
                capture.launch(manager.createScreenCaptureIntent())
            }
        }
        val stop = Button(this).apply {
            text = "إيقاف البث"
            setOnClickListener { startService(Intent(this@MainActivity, ScreenStreamService::class.java).setAction(ScreenStreamService.ACTION_STOP)); status.text = "تم إرسال طلب إيقاف البث." }
        }
        status = TextView(this).apply { text = "جاهز"; textSize = 14f }
        listOf(heading, hint, endpoint, start, stop, status).forEach { view ->
            layout.addView(view, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        setContentView(layout)
    }
}
