package expo.modules.topiroh

/** rust/src/android.rs */
object IrohNative {
  // Missing for CPU types we don't build for; the app then hides iroh features
  val loaded: Boolean = try {
    System.loadLibrary("top_iroh")
    true
  } catch (e: Throwable) {
    false
  }

  @JvmStatic external fun call(request: String): String

  @JvmStatic external fun nextEvent(timeoutMs: Int): String?
}
