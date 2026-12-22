package com.focuslock

import android.accessibilityservice.AccessibilityService
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Rect
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityWindowInfo
import androidx.core.content.ContextCompat
import java.lang.ref.WeakReference

/**
 * Watches which app is on screen. During focus it covers the home screen with the
 * block screen and sends any app that is not allowed back home.
 */
class LockService : AccessibilityService() {

    lateinit var store: LockStore
    private lateinit var overlay: BlockOverlay
    private val main = Handler(Looper.getMainLooper())

    private var homePkgs: Set<String> = emptySet()
    private var lastBlockAt = 0L
    private var lastBlockedPkg = ""
    private var graceUntil = 0L
    private var lastTopAllowed = false
    private var handoffPkg: String? = null
    private var handoffSince = 0L
    private var wasEmergency = false
    private var pending = false

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            when (i.action) {
                Intent.ACTION_SCREEN_OFF -> overlay.hide(false)
                else -> schedule(250)
            }
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        store = LockStore(this)
        overlay = BlockOverlay(this)
        homePkgs = findHomePackages()
        val f = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_USER_PRESENT)
            addAction(Intent.ACTION_TIME_CHANGED)
            addAction(Intent.ACTION_TIMEZONE_CHANGED)
        }
        ContextCompat.registerReceiver(this, screenReceiver, f, ContextCompat.RECEIVER_EXPORTED)
        instance = WeakReference(this)
        wasEmergency = store.emergencyActive()
        if (wasEmergency) Notifier.showEmergency(this, store.emergencyUntil)
        Log.i(TAG, "service connected")
        main.post(tick)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null || !::store.isInitialized) return
        when (event.eventType) {
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED,
            AccessibilityEvent.TYPE_WINDOWS_CHANGED -> schedule(60)
            AccessibilityEvent.TYPE_NOTIFICATION_STATE_CHANGED -> {
                // A call rings as a notification: check right away and again a moment later.
                schedule(120)
                main.postDelayed({ schedule(0) }, 1200)
            }
            AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED -> {
                val p = event.packageName?.toString() ?: return
                if (!overlay.isShown && store.focusActive() && !store.isAllowed(p, packageName) && p !in homePkgs) schedule(120)
            }
        }
    }

    override fun onInterrupt() {}

    /** Re-checks every 10 s, so focus starts and emergencies end on time. */
    private val tick = object : Runnable {
        override fun run() {
            evaluate()
            main.postDelayed(this, 10_000)
        }
    }

    fun schedule(delayMs: Long = 60) {
        if (pending) return
        pending = true
        main.postDelayed({
            pending = false
            try {
                evaluate()
            } catch (e: Exception) {
                Log.w(TAG, "evaluate failed: ${e.message}")
            }
        }, delayMs)
    }

    private fun evaluate() {
        val now = System.currentTimeMillis()

        // Emergency just ended: clear its notification.
        val emergency = store.emergencyActive(now)
        if (wasEmergency && !emergency) {
            Notifier.cancel(this)
            Log.i(TAG, "emergency ended")
        }
        val endedNow = wasEmergency && !emergency
        wasEmergency = emergency

        // Never draw over the lock screen or a dark screen.
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val km = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        if (!pm.isInteractive || km.isKeyguardLocked) {
            overlay.hide(false)
            return
        }

        // A phone call is ringing or in progress: never stand in the way.
        if (inPhoneCall()) {
            overlay.hide(true)
            return
        }

        if (!store.focusActive(now)) {
            handoffPkg = null
            overlay.hide(true)
            return
        }

        val top = topApp() ?: return // a system window is in front: leave things as they are
        val pkg = top
        val t = SystemClock.elapsedRealtime()

        when {
            store.isAllowed(pkg, packageName) -> {
                lastTopAllowed = true
                handoffPkg = null
                openingPkg = null
                graceUntil = 0 // the app is up: Home must be covered again right away
                overlay.hide(true)
            }
            pkg in homePkgs -> {
                if (t < graceUntil) return // an allowed app is opening
                lastTopAllowed = false
                handoffPkg = null
                overlay.show(null)
                if (endedNow) overlay.flash("Emergency time is over")
            }
            pkg in LockStore.HANDOFF && (lastTopAllowed || (handoffPkg == pkg && t - handoffSince < LockStore.HANDOFF_MS)) -> {
                // Opened by an allowed app (payment page, browser tab, update sheet).
                if (handoffPkg != pkg) {
                    handoffPkg = pkg
                    handoffSince = t
                }
                lastTopAllowed = false
                overlay.hide(true)
            }
            else -> block(pkg)
        }
    }

    private fun block(pkg: String) {
        lastTopAllowed = false
        handoffPkg = null
        val t = SystemClock.elapsedRealtime()
        if (pkg == lastBlockedPkg && t - lastBlockAt < 700) return
        lastBlockedPkg = pkg
        lastBlockAt = t
        Log.i(TAG, "block $pkg")
        performGlobalAction(GLOBAL_ACTION_HOME)
        val label = try {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
        } catch (e: Exception) {
            null
        }
        overlay.show(label)
    }

    /** Package of the app filling the screen, or null when a system window is in front. */
    private fun topApp(): String? {
        val list = try {
            windows
        } catch (e: Exception) {
            null
        }
        if (list.isNullOrEmpty()) return rootInActiveWindow?.packageName?.toString()
        val screen = screenArea()
        for (w in list) {
            if (!w.isActive && !w.isFocused) continue
            if (w.type != AccessibilityWindowInfo.TYPE_APPLICATION) return null
            val p = w.root?.packageName?.toString() ?: return null
            if (p == packageName) return p
            val r = Rect()
            w.getBoundsInScreen(r)
            val area = r.width().toLong() * r.height().toLong()
            if (screen > 0 && area * 10 < screen * 4) return null // small pop-up or split half: ignore
            return p
        }
        return null
    }

    private fun inPhoneCall(): Boolean = try {
        val mode = (getSystemService(Context.AUDIO_SERVICE) as AudioManager).mode
        mode == AudioManager.MODE_RINGTONE || mode == AudioManager.MODE_IN_CALL
    } catch (e: Exception) {
        false
    }

    private fun screenArea(): Long = try {
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val dm = android.util.DisplayMetrics()
        @Suppress("DEPRECATION")
        wm.defaultDisplay.getRealMetrics(dm)
        dm.widthPixels.toLong() * dm.heightPixels.toLong()
    } catch (e: Exception) {
        0L
    }

    private fun findHomePackages(): Set<String> {
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        return packageManager.queryIntentActivities(i, 0)
            .mapNotNull { it.activityInfo?.packageName }
            .filter { it != "com.android.settings" && it != packageName }
            .toSet()
    }

    // ---- called by the block screen --------------------------------------------

    /** Allowed apps that are installed, as (package, label), sorted by label. */
    fun allowedApps(): List<Pair<String, String>> {
        val pm = packageManager
        return store.allowed.filter { it !in LockStore.NEVER_ALLOWED }.mapNotNull { pkg ->
            if (pm.getLaunchIntentForPackage(pkg) == null) return@mapNotNull null
            val label = try {
                pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
            } catch (e: Exception) {
                return@mapNotNull null
            }
            pkg to label
        }.sortedBy { it.second.lowercase() }
    }

    private var openingPkg: String? = null

    fun openAllowed(pkg: String) {
        val intent = BlockOverlay.launchIntent(this, pkg) ?: return
        val label = allowedApps().firstOrNull { it.first == pkg }?.second ?: ""
        graceUntil = SystemClock.elapsedRealtime() + 8000
        lastTopAllowed = true
        openingPkg = pkg
        overlay.showOpening(label)
        try {
            startActivity(intent)
            Log.i(TAG, "open $pkg")
        } catch (e: Exception) {
            graceUntil = 0
        }
        // If the app never comes up, return to the block screen with a note.
        main.postDelayed({
            if (openingPkg == pkg && overlay.isShown) {
                openingPkg = null
                overlay.endOpening()
                if (label.isNotEmpty()) overlay.flash("$label didn't open")
            }
        }, 8200)
    }

    fun startEmergency(reason: String) {
        if (!store.startEmergency(reason)) {
            overlay.refresh()
            return
        }
        wasEmergency = true
        Log.i(TAG, "emergency start reason=$reason left=${store.emergencyLeft()}")
        Notifier.showEmergency(this, store.emergencyUntil)
        overlay.resetPanels()
        overlay.hide(true)
        val until = store.emergencyUntil
        main.postDelayed({ schedule(0) }, (until - System.currentTimeMillis()).coerceAtLeast(0) + 300)
    }

    fun endEmergencyNow() {
        store.endEmergency()
        schedule(0)
    }

    fun refreshRules() {
        homePkgs = findHomePackages()
        schedule(0)
    }

    override fun onUnbind(intent: Intent?): Boolean {
        instance = null
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        instance = null
        main.removeCallbacksAndMessages(null)
        try {
            unregisterReceiver(screenReceiver)
        } catch (e: Exception) {
        }
        if (::overlay.isInitialized) overlay.hide(false)
        super.onDestroy()
    }

    companion object {
        const val TAG = "FocusLock"

        @Volatile
        private var instance: WeakReference<LockService>? = null

        fun current(): LockService? = instance?.get()
    }
}
