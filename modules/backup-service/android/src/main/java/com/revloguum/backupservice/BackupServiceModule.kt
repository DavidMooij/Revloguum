package com.revloguum.backupservice

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BackupServiceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BackupService")

    Events("onCancelRequested")

    OnCreate {
      BackupServiceBridge.module = this@BackupServiceModule
    }

    OnDestroy {
      BackupServiceBridge.module = null
    }

    Function("start") { title: String, body: String, cancelLabel: String ->
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(context, BackupForegroundService::class.java).apply {
        action = BackupForegroundService.ACTION_START
        putExtra(BackupForegroundService.EXTRA_TITLE, title)
        putExtra(BackupForegroundService.EXTRA_BODY, body)
        putExtra(BackupForegroundService.EXTRA_CANCEL_LABEL, cancelLabel)
      }
      ContextCompat.startForegroundService(context, intent)
      true
    }

    Function("update") { title: String, body: String ->
      BackupForegroundService.instance?.updateNotification(title, body)
    }

    Function("stop") { title: String, body: String ->
      BackupForegroundService.instance?.finish(title, body)
    }
  }
}

object BackupServiceBridge {
  @Volatile
  var module: BackupServiceModule? = null

  fun requestCancel() {
    module?.sendEvent("onCancelRequested")
  }
}
