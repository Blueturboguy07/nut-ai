package expo.modules.publiklaunch

import android.icu.util.LocaleData
import android.icu.util.TimeZone
import android.icu.util.ULocale
import android.os.Build
import android.os.Process
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale

/**
 * The native half of the publik module's launch switches (modules/publik-launch/index.ts).
 * BuildConfig.PUBLIK_TEST_HOOKS is true only in a CI test build: a release build
 * reads no intent extra, so an exported activity forwards nothing to the module.
 */
class PublikLaunchModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PublikLaunch")

    // A string extra of the launching intent: `adb shell am start -n com.nutai.app/.MainActivity -e <NAME> <value>`.
    Function("value") { name: String ->
      if (BuildConfig.PUBLIK_TEST_HOOKS) appContext.currentActivity?.intent?.getStringExtra(name)?.takeIf { it.isNotEmpty() } else null
    }

    // The self-test line: stdout (logcat tag System.out) and logcat tag "publik".
    Function("printLine") { line: String ->
      if (BuildConfig.PUBLIK_TEST_HOOKS) {
        println(line)
        Log.i("publik", line)
      }
      Unit
    }

    Function("exit") {
      if (BuildConfig.PUBLIK_TEST_HOOKS) {
        appContext.currentActivity?.finishAffinity()
        Process.killProcess(Process.myPid())
      }
      Unit
    }

    // No App Store on Android: no storefront (the JS reads "" as none).
    Function("storefrontCountry") {
      ""
    }

    // Android: no iOS simulator (the purchase-link rule, publik-core.ts purchaseLinksFor).
    Function("isSimulator") {
      false
    }

    // Every build: the measurement system of the phone. It follows the region, and on new
    // versions of Android the person can change it (Settings, Regional preferences).
    Function("usesMetric") {
      val locale = Locale.getDefault()
      if (Build.VERSION.SDK_INT >= 28) LocaleData.getMeasurementSystem(ULocale.forLocale(locale)) != LocaleData.MeasurementSystem.US
      else locale.country !in setOf("US", "LR")
    }

    // Every build: the country of the phone, in English like the app. No location is read.
    // Android has no region apart from the language, and a phone in "English (United States)"
    // is used in every country: then the country of its time zone counts.
    Function("regionName") {
      val zone = runCatching { TimeZone.getRegion(TimeZone.getDefault().id) }.getOrNull().orEmpty()
      val code = Locale.getDefault().country.let { if (it == "US" && zone.length == 2) zone else it }
      if (code.length == 2) Locale("", code).getDisplayCountry(Locale.ENGLISH) else null
    }

    // Every build: one line in logcat (tag "publik"). Never a secret.
    Function("logLine") { line: String ->
      Log.i("publik", line)
      Unit
    }
  }
}
