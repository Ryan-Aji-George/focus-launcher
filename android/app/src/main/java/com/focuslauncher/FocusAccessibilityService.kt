package com.focuslauncher

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.graphics.Rect
import android.view.WindowManager
import android.view.accessibility.AccessibilityWindowInfo
import android.os.Build
import java.lang.ref.WeakReference
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Toast

/**
 * Closes blocked apps the moment they come to the front (however they were
 * opened) and keeps YouTube out of Shorts, Subscriptions and Library.
 */
class FocusAccessibilityService : AccessibilityService() {

    private lateinit var store: FocusStore
    private val main = Handler(Looper.getMainLooper())
    private var lastBlockAt = 0L
    private var lastBlockedPkg = ""
    private var ytPending = false
    private var lastYtActionAt = 0L

    override fun onServiceConnected() {
        super.onServiceConnected()
        store = FocusStore(this)
        instance = WeakReference(this)
        android.util.Log.i("FocusPerf", "service connected")
    }

    /** Turns the screen off (Android 9+). */
    fun lockScreen(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && performGlobalAction(GLOBAL_ACTION_LOCK_SCREEN)

    override fun onUnbind(intent: Intent?): Boolean {
        instance = null
        return super.onUnbind(intent)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (BuildConfig.UNLOCKED) return // unlocked version: no blocking, no YouTube filters
        if (event == null || !::store.isInitialized) return
        val pkg = event.packageName?.toString()

        when (event.eventType) {
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED,
            AccessibilityEvent.TYPE_WINDOWS_CHANGED -> scheduleForegroundCheck(pkg)
            AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED ->
                // Cheap pre-check: only blocked apps can need a second look.
                if (pkg != null && store.shouldBlock(pkg, packageName)) scheduleForegroundCheck(pkg)
        }

        if (pkg == FocusStore.YOUTUBE && (store.ytShorts || store.ytSubs || store.ytLibrary)) {
            scheduleYouTubeCheck()
        }
    }

    // ---- foreground check -------------------------------------------------

    private var fgPending = false
    private var hintPkg: String? = null

    private fun scheduleForegroundCheck(pkg: String?) {
        if (pkg != null) hintPkg = pkg
        if (fgPending) return
        fgPending = true
        main.postDelayed({
            fgPending = false
            val hint = hintPkg
            hintPkg = null
            try {
                checkForeground(hint)
            } catch (ignored: Exception) {
            }
        }, 90)
    }

    /**
     * Blocks only when a blocked app owns the active, screen-filling window. Small
     * pop-ups that a blocked app shows inside another app (an in-app review or
     * update sheet from the Play Store, say) are left alone, so the app you
     * opened keeps working.
     */
    private fun checkForeground(hint: String?) {
        val list = try {
            windows
        } catch (ignored: Exception) {
            null
        }
        if (list.isNullOrEmpty()) {
            // Window list unavailable: fall back to the active window's package.
            val p = rootInActiveWindow?.packageName?.toString() ?: hint ?: return
            if (store.shouldBlock(p, packageName)) blockApp(p)
            return
        }
        val screen = screenArea()
        for (w in list) {
            if (w.type != AccessibilityWindowInfo.TYPE_APPLICATION) continue
            if (!w.isActive && !w.isFocused) continue
            val p = w.root?.packageName?.toString() ?: continue
            if (!store.shouldBlock(p, packageName)) continue
            val r = Rect()
            w.getBoundsInScreen(r)
            val area = r.width().toLong() * r.height().toLong()
            if (screen <= 0L || area * 10 >= screen * 6) {
                blockApp(p)
                return
            }
        }
    }

    private fun screenArea(): Long = try {
        val wm = getSystemService(WINDOW_SERVICE) as WindowManager
        val dm = android.util.DisplayMetrics()
        @Suppress("DEPRECATION")
        wm.defaultDisplay.getRealMetrics(dm)
        dm.widthPixels.toLong() * dm.heightPixels.toLong()
    } catch (ignored: Exception) {
        0L
    }

    override fun onInterrupt() {}

    // ---- whole-app blocking ---------------------------------------------

    private fun blockApp(pkg: String) {
        val now = SystemClock.elapsedRealtime()
        // One block per app per 800 ms is enough; the app is already gone.
        if (pkg == lastBlockedPkg && now - lastBlockAt < 800) return
        lastBlockedPkg = pkg
        lastBlockAt = now
        android.util.Log.i("FocusPerf", "block $pkg")
        performGlobalAction(GLOBAL_ACTION_HOME)
        val original = try {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
        } catch (ignored: Exception) {
            pkg
        }
        val label = store.nameFor(pkg, original)
        main.postDelayed({
            try {
                BlockActivity.show(this, label)
            } catch (ignored: Exception) {
            }
        }, 120)
    }

    // ---- YouTube --------------------------------------------------------

    private fun scheduleYouTubeCheck() {
        if (ytPending) return
        ytPending = true
        main.postDelayed({
            ytPending = false
            try {
                checkYouTube()
            } catch (ignored: Exception) {
            }
        }, 250)
    }

    private fun checkYouTube() {
        val root = rootInActiveWindow ?: return
        if (root.packageName?.toString() != FocusStore.YOUTUBE) return
        val now = SystemClock.elapsedRealtime()
        if (now - lastYtActionAt < 1200) return

        if (store.ytShorts && (hasAnyId(root, SHORTS_PLAYER_IDS) || selectedTab(root, listOf("Shorts")))) {
            leave(root, "Shorts", inPlayer = hasAnyId(root, SHORTS_PLAYER_IDS))
            return
        }
        if (store.ytSubs && selectedTab(root, listOf("Subscriptions"))) {
            leave(root, "Subscriptions", inPlayer = false)
            return
        }
        if (store.ytLibrary && selectedTab(root, listOf("Library", "You"))) {
            leave(root, "Library", inPlayer = false)
        }
    }

    private fun leave(root: AccessibilityNodeInfo, what: String, inPlayer: Boolean) {
        lastYtActionAt = SystemClock.elapsedRealtime()
        val home = if (inPlayer) null else findTab(root, "Home")
        val clicked = home != null && clickNodeOrParent(home)
        if (!clicked) performGlobalAction(GLOBAL_ACTION_BACK)
        Toast.makeText(this, "$what is off", Toast.LENGTH_SHORT).show()
    }

    private fun hasAnyId(root: AccessibilityNodeInfo, ids: List<String>): Boolean =
        ids.any { id -> root.findAccessibilityNodeInfosByViewId(id)?.any { it.isVisibleToUser } == true }

    /** A navigation tab with exactly this label that is currently selected. */
    private fun selectedTab(root: AccessibilityNodeInfo, labels: List<String>): Boolean {
        for (label in labels) {
            val node = findTab(root, label) ?: continue
            if (node.isSelected || node.parent?.isSelected == true) return true
        }
        return false
    }

    /** Finds a node whose text or description equals [label], preferring YouTube's tab bar. */
    private fun findTab(root: AccessibilityNodeInfo, label: String): AccessibilityNodeInfo? {
        val bars = PIVOT_BAR_IDS.flatMap { root.findAccessibilityNodeInfosByViewId(it) ?: emptyList() }
        for (bar in bars) {
            val hit = walk(bar, label, 0)
            if (hit != null) return hit
        }
        return root.findAccessibilityNodeInfosByText(label)
            ?.firstOrNull { matches(it, label) && it.isVisibleToUser }
    }

    private fun walk(node: AccessibilityNodeInfo?, label: String, depth: Int): AccessibilityNodeInfo? {
        if (node == null || depth > 8) return null
        if (matches(node, label)) return node
        for (i in 0 until node.childCount) {
            val hit = walk(node.getChild(i), label, depth + 1)
            if (hit != null) return hit
        }
        return null
    }

    private fun matches(n: AccessibilityNodeInfo, label: String): Boolean {
        val t = n.text?.toString()?.trim()
        val d = n.contentDescription?.toString()?.trim()
        return t.equals(label, ignoreCase = true) || d.equals(label, ignoreCase = true)
    }

    private fun clickNodeOrParent(node: AccessibilityNodeInfo): Boolean {
        var n: AccessibilityNodeInfo? = node
        var hops = 0
        while (n != null && hops < 4) {
            if (n.isClickable) return n.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            n = n.parent
            hops++
        }
        return false
    }

    override fun onDestroy() {
        instance = null
        main.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    companion object {
        @Volatile
        private var instance: WeakReference<FocusAccessibilityService>? = null

        fun current(): FocusAccessibilityService? = instance?.get()

        private const val YT = "com.google.android.youtube:id/"
        private val SHORTS_PLAYER_IDS = listOf(YT + "reel_recycler", YT + "reel_player_page_container", YT + "reel_watch_player")
        private val PIVOT_BAR_IDS = listOf(YT + "pivot_bar", YT + "navigation_rail", YT + "pivot_bar_container")
    }
}
