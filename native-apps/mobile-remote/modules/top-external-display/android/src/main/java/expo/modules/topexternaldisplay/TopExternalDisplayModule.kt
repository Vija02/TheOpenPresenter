package expo.modules.topexternaldisplay

import android.content.Context
import android.hardware.display.DisplayManager
import android.os.Handler
import android.os.Looper
import android.view.Display
import android.view.WindowManager
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TopExternalDisplayModule : Module() {
  private val presentations = mutableMapOf<String, RenderPresentation>()
  private var listener: DisplayManager.DisplayListener? = null
  private var lastInfo: Any? = null

  private val displayManager: DisplayManager?
    get() = appContext.reactContext?.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager

  override fun definition() = ModuleDefinition {
    Name("TopExternalDisplay")

    Events("onChange")

    OnCreate {
      val main = Handler(Looper.getMainLooper())
      val l = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(displayId: Int) = changed()

        override fun onDisplayRemoved(displayId: Int) {
          close(displayId.toString())
          changed()
        }

        override fun onDisplayChanged(displayId: Int) = changed()
      }
      listener = l
      displayManager?.registerDisplayListener(l, main)
    }

    OnDestroy {
      listener?.let { displayManager?.unregisterDisplayListener(it) }
      listener = null
      Handler(Looper.getMainLooper()).post { closeAll() }
    }

    // A presentation belongs to the activity that opened it
    OnActivityDestroys {
      closeAll()
    }

    AsyncFunction("getDisplays") {
      info()
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("show") { id: String, url: String, userAgent: String ->
      val display = externalDisplays().firstOrNull { it.displayId.toString() == id }
        ?: return@AsyncFunction false
      val activity = appContext.currentActivity ?: return@AsyncFunction false
      val current = presentations[id]
      if (current != null && current.isShowing) {
        current.load(url)
      } else {
        close(id)
        val next = RenderPresentation(activity, display, userAgent, url)
        try {
          next.show()
        } catch (e: WindowManager.InvalidDisplayException) {
          return@AsyncFunction false
        }
        presentations[id] = next
      }
      changed()
      true
    }.runOnQueue(Queues.MAIN)

    // No id: all of them
    AsyncFunction("hide") { id: String? ->
      val had = if (id == null) presentations.isNotEmpty() else presentations.containsKey(id)
      if (id == null) closeAll() else close(id)
      if (had) changed()
      had
    }.runOnQueue(Queues.MAIN)
  }

  private fun close(id: String) {
    presentations.remove(id)?.close()
  }

  private fun closeAll() {
    presentations.values.forEach { it.close() }
    presentations.clear()
  }

  private fun externalDisplays(): List<Display> =
    displayManager
      ?.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION)
      ?.filter { it.displayId != Display.DEFAULT_DISPLAY }
      .orEmpty()

  private fun info(): List<Map<String, Any?>> =
    externalDisplays().map { display ->
      val id = display.displayId.toString()
      val mode = display.mode
      mapOf(
        "id" to id,
        "name" to display.name,
        "kind" to "display",
        "width" to mode.physicalWidth,
        "height" to mode.physicalHeight,
        "showing" to (presentations[id]?.isShowing ?: false),
      )
    }

  // onDisplayChanged also fires for the phone's own screen, often
  private fun changed() {
    val next = info()
    if (next == lastInfo) return
    lastInfo = next
    sendEvent("onChange", mapOf("displays" to next))
  }
}
