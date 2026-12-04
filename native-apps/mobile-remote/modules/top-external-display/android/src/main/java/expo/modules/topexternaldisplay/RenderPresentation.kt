package expo.modules.topexternaldisplay

import android.annotation.SuppressLint
import android.app.Presentation
import android.content.Context
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Display
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient

private const val RETRY_MS = 3000L

class RenderPresentation(
  context: Context,
  display: Display,
  private val userAgent: String,
  private var url: String,
) : Presentation(context, display) {
  private var webView: WebView? = null
  private val handler = Handler(Looper.getMainLooper())
  private val retry = Runnable { webView?.loadUrl(url) }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    attachWebView()
  }

  fun load(next: String) {
    if (next == url) return
    url = next
    handler.removeCallbacks(retry)
    webView?.loadUrl(next)
  }

  fun close() {
    handler.removeCallbacks(retry)
    if (isShowing) dismiss()
    destroyWebView()
  }

  @SuppressLint("SetJavaScriptEnabled")
  private fun attachWebView() {
    val view = WebView(context)
    view.setBackgroundColor(Color.BLACK)
    view.settings.apply {
      javaScriptEnabled = true
      domStorageEnabled = true
      mediaPlaybackRequiresUserGesture = false
      userAgentString = "$userAgentString $userAgent"
    }
    // The cookie store is shared with the remote, so it's already signed in
    CookieManager.getInstance().setAcceptThirdPartyCookies(view, true)
    view.webViewClient = object : WebViewClient() {
      override fun onReceivedError(
        view: WebView,
        request: WebResourceRequest,
        error: WebResourceError,
      ) {
        if (!request.isForMainFrame) return
        handler.removeCallbacks(retry)
        handler.postDelayed(retry, RETRY_MS)
      }

      override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        if (view != webView) return true
        handler.post {
          destroyWebView()
          if (isShowing) attachWebView()
        }
        return true
      }
    }
    webView = view
    setContentView(
      view,
      ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
    )
    view.loadUrl(url)
  }

  private fun destroyWebView() {
    val view = webView ?: return
    webView = null
    (view.parent as? ViewGroup)?.removeView(view)
    view.destroy()
  }
}
