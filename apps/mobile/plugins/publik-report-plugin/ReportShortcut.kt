package com.example.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import com.facebook.react.ReactApplication

/**
 * "Report a Bug" in the menu of the app's icon. It tells publik-report.tsx to open the page, and shows the app as it is.
 * A shortcut that goes directly to MainActivity closes the screens that are open: Android always clears them.
 */
class ReportShortcut : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val running = (application as ReactApplication).reactHost?.currentReactContext
    val app = Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (running == null) app.setAction(Intent.ACTION_VIEW).setData(Uri.parse("publik-report:///"))
    startActivity(app)
    running?.emitDeviceEvent("publikReport", null)
    finish()
  }
}
