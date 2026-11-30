package expo.modules.topiroh

import android.content.Context
import android.net.wifi.WifiManager
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File

class TopIrohModule : Module() {
  @Volatile private var listening = false
  private var eventThread: Thread? = null
  private var initialized = false
  private var multicastLock: WifiManager.MulticastLock? = null

  private val context: Context
    get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "App isn't ready", null)

  override fun definition() = ModuleDefinition {
    Name("TopIroh")

    Events("onEvent")

    Function("isAvailable") { IrohNative.loaded }

    // Blocks until iroh answers, so it runs off the UI thread
    AsyncFunction("call") { request: String ->
      if (!IrohNative.loaded) {
        throw CodedException("ERR_UNAVAILABLE", "Not supported on this phone", null)
      }
      synchronized(this@TopIrohModule) {
        ensureInit()
        when (JSONObject(request).optString("cmd")) {
          // Android drops multicast packets unless an app holds this lock
          "discover_start" -> setMulticast(true)
          "discover_stop" -> setMulticast(false)
        }
        IrohNative.call(request)
      }
    }

    OnStartObserving { startEvents() }
    OnStopObserving { listening = false }
    OnDestroy {
      listening = false
      setMulticast(false)
    }
  }

  private fun ensureInit() {
    if (initialized) return
    val dir = File(context.filesDir, "iroh").apply { mkdirs() }
    val reply = JSONObject(IrohNative.call(JSONObject().put("cmd", "init").put("data_dir", dir.absolutePath).toString()))
    if (!reply.optBoolean("ok")) {
      throw CodedException("ERR_INIT", reply.optString("error", "Couldn't start"), null)
    }
    initialized = true
  }

  private fun setMulticast(on: Boolean) {
    if (on) {
      if (multicastLock?.isHeld == true) return
      val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager ?: return
      multicastLock = wifi.createMulticastLock("top-iroh").apply {
        setReferenceCounted(false)
        acquire()
      }
    } else {
      multicastLock?.takeIf { it.isHeld }?.release()
      multicastLock = null
    }
  }

  private fun startEvents() {
    if (!IrohNative.loaded || listening) return
    listening = true
    if (eventThread?.isAlive == true) return
    eventThread = Thread({
      while (listening) {
        val event = IrohNative.nextEvent(1000) ?: continue
        try {
          sendEvent("onEvent", mapOf("json" to event))
        } catch (_: Throwable) {
        }
      }
    }, "top-iroh-events").apply {
      isDaemon = true
      start()
    }
  }
}
