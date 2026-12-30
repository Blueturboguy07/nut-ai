package expo.modules.publiklaunch

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The updates for src/publik-update.tsx. The page draws the card and the settings. */
class PublikUpdateModule : Module() {
  companion object {
    /** The page said that nothing runs that an update would end. A page that starts, starts again or is gone did not say it. */
    @Volatile var free = false
      private set
  }

  private val tell = Runnable { sendEvent("change", mapOf("state" to PublikUpdate.state().toString())) }

  override fun definition() = ModuleDefinition {
    Name("PublikUpdate")
    Events("change")

    OnCreate {
      free = false
      PublikUpdate.listen(tell)
    }
    OnDestroy {
      free = false
      PublikUpdate.unlisten(tell)
    }

    // One button, or only the question for the state. All of PublikUpdate belongs to the main thread.
    AsyncFunction("act") { what: String ->
      when (what) {
        "update" -> PublikUpdate.update()
        "later" -> PublikUpdate.later()
        "ok" -> PublikUpdate.ok()
        "check" -> PublikUpdate.check()
        "automatic" -> PublikUpdate.setAutomatic(true)
        "by hand" -> PublikUpdate.setAutomatic(false)
      }
      PublikUpdate.state().toString()
    }.runOnQueue(Queues.MAIN)

    // "Not free" counts at once, before the main thread has time.
    Function("free") { yes: Boolean ->
      free = yes
      if (yes) Handler(Looper.getMainLooper()).post { if (free) PublikUpdate.free() }
    }
  }
}
