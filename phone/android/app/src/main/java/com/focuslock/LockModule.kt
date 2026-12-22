package com.focuslock

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import com.facebook.react.bridge.WritableMap

class LockModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

    private val store = LockStore(ctx)

    override fun getName(): String = "FocusLock"

    private fun stateMap(): WritableMap {
        val now = System.currentTimeMillis()
        val m = Arguments.createMap()
        m.putBoolean("setupDone", store.setupDone)
        m.putBoolean("free", store.isFree(now))
        m.putBoolean("focusActive", store.focusActive(now))
        m.putInt("startMin", store.startMin)
        m.putInt("endMin", store.endMin)
        val allowed = Arguments.createArray()
        store.allowed.forEach { allowed.pushString(it) }
        m.putArray("allowed", allowed)
        m.putInt("weeklyLimit", store.weeklyLimit)
        m.putInt("emergencyMinutes", store.emergencyMinutes)
        m.putDouble("emergencyUntil", store.emergencyUntil.toDouble())
        m.putBoolean("emergencyActive", store.emergencyActive(now))
        m.putInt("used", store.usedThisWeek(now))
        m.putInt("left", store.emergencyLeft(now))
        val log = Arguments.createArray()
        store.log.takeLast(20).reversed().forEach { (t, r) ->
            val e = Arguments.createMap()
            e.putDouble("t", t.toDouble())
            e.putString("r", r)
            log.pushMap(e)
        }
        m.putArray("log", log)
        m.putBoolean("serviceOn", isServiceEnabled() && LockService.current() != null)
        m.putBoolean("overlayOk", Settings.canDrawOverlays(ctx))
        m.putBoolean("notifyOk", NotificationManagerCompat.from(ctx).areNotificationsEnabled())
        m.putBoolean("batteryOk", isIgnoringBattery())
        return m
    }

    @ReactMethod
    fun getState(promise: Promise) {
        try {
            promise.resolve(stateMap())
        } catch (e: Exception) {
            promise.reject("STATE", e.message, e)
        }
    }

    @ReactMethod
    fun getApps(promise: Promise) {
        try {
            val pm = ctx.packageManager
            val seen = HashSet<String>()
            val arr = Arguments.createArray()
            pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
                .mapNotNull { ri ->
                    val p = ri.activityInfo?.packageName ?: return@mapNotNull null
                    if (p == ctx.packageName || p in LockStore.NEVER_ALLOWED || !seen.add(p)) return@mapNotNull null
                    p to ri.loadLabel(pm).toString().trim().ifEmpty { p }
                }
                .sortedBy { it.second.lowercase() }
                .forEach { (p, label) ->
                    val m = Arguments.createMap()
                    m.putString("pkg", p)
                    m.putString("label", label)
                    m.putBoolean("always", p in LockStore.ALWAYS_ALLOWED)
                    arr.pushMap(m)
                }
            promise.resolve(arr)
        } catch (e: Exception) {
            promise.reject("APPS", e.message, e)
        }
    }

    @ReactMethod
    fun save(patch: ReadableMap, promise: Promise) {
        if (!store.canEdit()) {
            promise.reject("LOCKED", "Settings open at " + LockRules.fmt(store.startMin))
            return
        }
        try {
            if (patch.hasKey("allowed") && patch.getType("allowed") == ReadableType.Array) {
                store.allowed = patch.getArray("allowed")!!.toArrayList()
                    .mapNotNull { it as? String }
                    .filter { it !in LockStore.NEVER_ALLOWED && it != ctx.packageName }
                    .toSet()
            }
            if (patch.hasKey("weeklyLimit")) store.weeklyLimit = patch.getInt("weeklyLimit").coerceIn(0, 7)
            if (patch.hasKey("emergencyMinutes")) {
                val v = patch.getInt("emergencyMinutes")
                if (v !in listOf(5, 10, 15, 30, 60)) {
                    promise.reject("BAD", "Choose 5, 10, 15, 30 or 60 minutes")
                    return
                }
                store.emergencyMinutes = v
            }
            val start = if (patch.hasKey("startMin")) patch.getInt("startMin") else store.startMin
            val end = if (patch.hasKey("endMin")) patch.getInt("endMin") else store.endMin
            if (start !in 0..1439 || end !in 0..1439 || start == end) {
                promise.reject("BAD_TIME", "Start and end must differ")
                return
            }
            store.startMin = start
            store.endMin = end
            LockService.current()?.refreshRules()
            promise.resolve(stateMap())
        } catch (e: Exception) {
            promise.reject("SAVE", e.message, e)
        }
    }

    /** Gives back this week's emergency unlocks. Only in the free window. */
    @ReactMethod
    fun resetWeek(promise: Promise) {
        if (!store.canEdit()) {
            promise.reject("LOCKED", "Only during the free window")
            return
        }
        store.resetAt = System.currentTimeMillis()
        promise.resolve(stateMap())
    }

    @ReactMethod
    fun finishSetup(promise: Promise) {
        store.setupDone = true
        LockService.current()?.refreshRules()
        promise.resolve(stateMap())
    }

    @ReactMethod
    fun endEmergency(promise: Promise) {
        store.endEmergency()
        Notifier.cancel(ctx)
        LockService.current()?.endEmergencyNow()
        promise.resolve(stateMap())
    }

    // ---- setup shortcuts -------------------------------------------------------

    private fun open(intent: Intent, promise: Promise) {
        try {
            val starter: Context = currentActivity ?: ctx
            if (starter === ctx) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            starter.startActivity(intent)
            promise.resolve("ok")
        } catch (e: Exception) {
            promise.reject("OPEN", e.message, e)
        }
    }

    @ReactMethod
    fun openOverlaySettings(promise: Promise) =
        open(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + ctx.packageName)), promise)

    @ReactMethod
    fun openAccessibilitySettings(promise: Promise) {
        // While blocking runs during focus, this stays shut so it can't be switched off.
        if (store.focusActive() && LockService.current() != null) {
            promise.reject("LOCKED", "Locked during focus")
            return
        }
        open(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS), promise)
    }

    @ReactMethod
    fun openBatterySettings(promise: Promise) {
        val i = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx.packageName))
        if (i.resolveActivity(ctx.packageManager) != null) open(i, promise)
        else open(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS), promise)
    }

    @ReactMethod
    fun openNotificationSettings(promise: Promise) =
        open(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName), promise)

    @ReactMethod
    fun markReady() {
        Log.i("FocusPerf", "ready")
    }

    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Double) {}

    private fun isServiceEnabled(): Boolean {
        val enabled = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        val mine = ComponentName(ctx, LockService::class.java)
        return enabled.split(':').any { ComponentName.unflattenFromString(it) == mine }
    }

    private fun isIgnoringBattery(): Boolean = try {
        (ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(ctx.packageName)
    } catch (e: Exception) {
        true
    }
}
