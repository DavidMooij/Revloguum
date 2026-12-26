package com.revloguum.backupservice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat

class BackupForegroundService : Service() {
  companion object {
    const val ACTION_START = "com.revloguum.backupservice.START"
    const val ACTION_CANCEL = "com.revloguum.backupservice.CANCEL"
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"
    const val EXTRA_CANCEL_LABEL = "cancelLabel"
    const val CHANNEL_ID = "revlog-backup"
    const val NOTIFICATION_ID = 4742
    const val WATCHDOG_TIMEOUT_MS = 60_000L

    @Volatile
    var instance: BackupForegroundService? = null
      private set
  }

  private val handler = Handler(Looper.getMainLooper())
  private val watchdog = Runnable { removeNotificationAndStop() }
  private var cancelLabel: String = ""
  private var cancelRequested: Boolean = false

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
    createChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_START -> {
        cancelRequested = false
        val title = intent.getStringExtra(EXTRA_TITLE) ?: ""
        val body = intent.getStringExtra(EXTRA_BODY) ?: ""
        cancelLabel = intent.getStringExtra(EXTRA_CANCEL_LABEL) ?: ""
        val notification = buildNotification(title, body, cancelLabel, ongoing = true)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
          startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
          startForeground(NOTIFICATION_ID, notification)
        }
        armWatchdog()
      }

      ACTION_CANCEL -> {
        cancelRequested = true
        BackupServiceBridge.requestCancel()
        removeNotificationAndStop()
      }
    }

    return START_NOT_STICKY
  }

  fun updateNotification(title: String, body: String) {
    handler.post {
      if (instance !== this || cancelRequested) return@post
      armWatchdog()
      notificationManager().notify(NOTIFICATION_ID, buildNotification(title, body, cancelLabel, ongoing = true))
    }
  }

  fun finish(title: String, body: String) {
    handler.post {
      if (cancelRequested) {
        removeNotificationAndStop()
        return@post
      }

      handler.removeCallbacks(watchdog)

      if (title.isNotEmpty()) {
        val notification = buildNotification(title, body, "", ongoing = false)
        stopForeground(STOP_FOREGROUND_DETACH)
        notificationManager().notify(NOTIFICATION_ID, notification)
      } else {
        stopForeground(STOP_FOREGROUND_REMOVE)
      }

      stopSelf()
    }
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    removeNotificationAndStop()
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    handler.removeCallbacks(watchdog)
    if (instance === this) instance = null
    super.onDestroy()
  }

  private fun armWatchdog() {
    handler.removeCallbacks(watchdog)
    handler.postDelayed(watchdog, WATCHDOG_TIMEOUT_MS)
  }

  private fun removeNotificationAndStop() {
    handler.removeCallbacks(watchdog)
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun notificationManager(): NotificationManager = getSystemService(NotificationManager::class.java)

  private fun createChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel = NotificationChannel(CHANNEL_ID, "Revloguum backup", NotificationManager.IMPORTANCE_LOW).apply {
      description = "Progress of running backups"
      setShowBadge(false)
    }
    notificationManager().createNotificationChannel(channel)
  }

  private fun buildNotification(title: String, body: String, cancelLabel: String, ongoing: Boolean): Notification {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
    val contentIntent = launchIntent?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    val builder = NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle(title)
      .setContentText(body)
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setOngoing(ongoing)
      .setAutoCancel(!ongoing)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)

    if (ongoing) builder.setProgress(0, 0, true)
    if (contentIntent != null) builder.setContentIntent(contentIntent)

    if (ongoing && cancelLabel.isNotEmpty()) {
      val cancelIntent = Intent(this, BackupForegroundService::class.java).apply { action = ACTION_CANCEL }
      val cancelPendingIntent =
        PendingIntent.getService(this, 1, cancelIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      builder.addAction(android.R.drawable.ic_menu_close_clear_cancel, cancelLabel, cancelPendingIntent)
    }

    return builder.build()
  }
}
