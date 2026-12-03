package expo.modules.topwebview

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// injectJavaScript waits while the app is in the background; this doesn't
class TopWebViewModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TopWebView")

    AsyncFunction("evaluate") { viewTag: Int, script: String ->
      val root = appContext.findView<View>(viewTag) ?: return@AsyncFunction false
      val webView = findWebView(root) ?: return@AsyncFunction false
      webView.evaluateJavascript(script, null)
      true
    }.runOnQueue(Queues.MAIN)
  }

  private fun findWebView(view: View): WebView? {
    if (view is WebView) return view
    if (view is ViewGroup) {
      for (i in 0 until view.childCount) {
        findWebView(view.getChildAt(i))?.let { return it }
      }
    }
    return null
  }
}
