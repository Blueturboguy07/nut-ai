package expo.modules.publiklaunch

import android.app.Application
import android.content.Context
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package
import java.util.function.BooleanSupplier

/** Starts the updates from publikhq.com ([PublikUpdate]) in Application.onCreate, before the first page. */
class PublikLaunchPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> = listOf(
    object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) {
        PublikUpdate.late = true
        PublikUpdate.busy = BooleanSupplier { !PublikUpdateModule.free }
        PublikUpdate.start(application, "nut-ai")
      }
    },
  )
}
