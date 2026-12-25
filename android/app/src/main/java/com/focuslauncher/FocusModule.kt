package com.focuslauncher

import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.lang.ref.WeakReference

class FocusModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

    private val store = FocusStore(ctx)

    init {
        instance = WeakReference(this)
    }

    override fun getName(): String = "FocusNative"

    // ---- state -----------------------------------------------------------

    private fun stateMap(): WritableMap {
        val m = Arguments.createMap()
        m.putBoolean("free", store.isFree())
        m.putBoolean("setupDone", store.setupDone)
        m.putBoolean("unlocked", BuildConfig.UNLOCKED)
        m.putInt("startMin", store.startMin)
        m.putInt("endMin", store.endMin)
        val blocked = Arguments.createArray()
        store.blocked.forEach { blocked.pushString(it) }
        m.putArray("blocked", blocked)
        val home = Arguments.createArray()
        store.home.forEach { home.pushString(it) }
        m.putArray("home", home)
        m.putBoolean("ytShorts", store.ytShorts)
        m.putBoolean("ytSubs", store.ytSubs)
        m.putBoolean("ytLibrary", store.ytLibrary)
        m.putString("drive", store.drive)
        // "On" means switched on in Android AND actually running right now.
        m.putBoolean("serviceOn", isServiceEnabled() && FocusAccessibilityService.current() != null)
        m.putBoolean("batteryOk", isIgnoringBattery())
        m.putBoolean("isDefaultLauncher", isDefaultLauncher())
        m.putString("ownPackage", ctx.packageName)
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

    /**
     * Installed apps, served instantly from a saved list (so the home screen is
     * ready right after a reboot) and refreshed in the background when needed.
     */
    @ReactMethod
    fun getApps(promise: Promise) {
        try {
            var list = appCache
            if (list == null) {
                list = loadSavedApps()
                if (list != null) appCache = list
            }
            if (list == null) {
                list = scanApps()
                appCache = list
                saveApps(list)
                appsDirty = false
            } else if (appsDirty) {
                rescanInBackground()
            }
            val names = store.names
            val arr = Arguments.createArray()
            list.map { (pkg, original) -> Triple(pkg, names[pkg] ?: original, original) }
                .sortedBy { it.second.lowercase() }
                .forEach { (pkg, label, original) ->
                    val m = Arguments.createMap()
                    m.putString("pkg", pkg)
                    m.putString("label", label)
                    m.putString("original", original)
                    m.putBoolean("renamed", label != original)
                    arr.pushMap(m)
                }
            promise.resolve(arr)
        } catch (e: Exception) {
            promise.reject("APPS", e.message, e)
        }
    }

    private fun scanApps(): List<Pair<String, String>> {
        val pm = ctx.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val seen = HashSet<String>()
        return pm.queryIntentActivities(intent, 0)
            .mapNotNull { ri ->
                val pkg = ri.activityInfo?.packageName ?: return@mapNotNull null
                if (pkg == ctx.packageName || !seen.add(pkg)) return@mapNotNull null
                pkg to ri.loadLabel(pm).toString().trim().ifEmpty { pkg }
            }
            .sortedBy { it.second.lowercase() }
    }

    private fun rescanInBackground() {
        if (scanning) return
        scanning = true
        Thread {
            try {
                val fresh = scanApps()
                appsDirty = false
                if (fresh != appCache) {
                    appCache = fresh
                    saveApps(fresh)
                    emit("focusPackagesChanged")
                }
            } catch (e: Exception) {
            } finally {
                scanning = false
            }
        }.start()
    }

    private fun loadSavedApps(): List<Pair<String, String>>? = try {
        val raw = ctx.getSharedPreferences(CACHE_PREFS, Context.MODE_PRIVATE).getString("apps", null)
        if (raw == null) {
            null
        } else {
            val a = org.json.JSONArray(raw)
            (0 until a.length()).map { i ->
                val row = a.getJSONArray(i)
                row.getString(0) to row.getString(1)
            }.takeIf { it.isNotEmpty() }
        }
    } catch (e: Exception) {
        null
    }

    private fun saveApps(list: List<Pair<String, String>>) {
        val a = org.json.JSONArray()
        list.forEach { (pkg, label) -> a.put(org.json.JSONArray().put(pkg).put(label)) }
        ctx.getSharedPreferences(CACHE_PREFS, Context.MODE_PRIVATE).edit().putString("apps", a.toString()).apply()
    }

    /** Logged when the home screen is ready; used by the device test to time start-up. */
    @ReactMethod
    fun markReady() {
        android.util.Log.i("FocusPerf", "ready")
    }

    // ---- editing (locked outside the free window) -----------------------

    @ReactMethod
    fun save(patch: ReadableMap, promise: Promise) {
        if (!store.canEdit()) {
            promise.reject("LOCKED", "Settings are locked until " + FocusStore.fmt(store.startMin))
            return
        }
        try {
            if (patch.hasKey("blocked") && patch.getType("blocked") == ReadableType.Array) {
                val list = patch.getArray("blocked")!!.toArrayList().mapNotNull { it as? String }
                val clean = list.filter { it != ctx.packageName && it !in FocusStore.NEVER_BLOCK }.toSet()
                store.blocked = clean
                store.home = store.home.filter { it !in clean }
            }
            if (patch.hasKey("home") && patch.getType("home") == ReadableType.Array) {
                val blocked = store.blocked
                val list = patch.getArray("home")!!.toArrayList().mapNotNull { it as? String }
                store.home = list.distinct().filter { it !in blocked }.take(5)
            }
            if (patch.hasKey("ytShorts")) store.ytShorts = patch.getBoolean("ytShorts")
            if (patch.hasKey("ytSubs")) store.ytSubs = patch.getBoolean("ytSubs")
            if (patch.hasKey("ytLibrary")) store.ytLibrary = patch.getBoolean("ytLibrary")
            if (patch.hasKey("drive")) {
                val d = (patch.getString("drive") ?: "").trim()
                if (d.isNotEmpty() && !d.startsWith("http://", true) && !d.startsWith("https://", true)) {
                    promise.reject("BAD_LINK", "Link must start with https://")
                    return
                }
                store.drive = d
            }
            val start = if (patch.hasKey("startMin")) patch.getInt("startMin") else store.startMin
            val end = if (patch.hasKey("endMin")) patch.getInt("endMin") else store.endMin
            if (start !in 0..1439 || end !in 0..1439 || start == end) {
                promise.reject("BAD_TIME", "Start and end must differ")
                return
            }
            store.startMin = start
            store.endMin = end
            promise.resolve(stateMap())
        } catch (e: Exception) {
            promise.reject("SAVE", e.message, e)
        }
    }

    @ReactMethod
    fun finishSetup(promise: Promise) {
        store.setupDone = true
        promise.resolve(stateMap())
    }

    // ---- launching --------------------------------------------------------

    @ReactMethod
    fun launchApp(pkg: String, promise: Promise) {
        try {
            android.util.Log.i("FocusPerf", "launch $pkg activity=${currentActivity != null}")
            if (store.shouldBlock(pkg, ctx.packageName)) {
                BlockActivity.show(ctx, labelFor(pkg))
                promise.resolve("blocked")
                return
            }
            val intent = ctx.packageManager.getLaunchIntentForPackage(pkg)
            if (intent == null) {
                promise.resolve("missing")
                if (appCache?.any { it.first == pkg } == true) invalidateApps()
                return
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
            // Starting from the visible activity is the most reliable way to open an app.
            val starter: Context = currentActivity ?: ctx
            try {
                starter.startActivity(intent)
            } catch (e: android.content.ActivityNotFoundException) {
                ctx.startActivity(intent)
            }
            promise.resolve("ok")
        } catch (e: Exception) {
            promise.reject("LAUNCH", e.message, e)
        }
    }

    @ReactMethod
    fun openUrl(url: String, promise: Promise) {
        try {
            val u = url.trim()
            if (!u.startsWith("http://", true) && !u.startsWith("https://", true)) {
                promise.reject("BAD_LINK", "Not a web link")
                return
            }
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(intent)
            promise.resolve("ok")
        } catch (e: Exception) {
            promise.reject("OPEN", e.message, e)
        }
    }

    @ReactMethod
    fun openClaude(promise: Promise) {
        try {
            val intent = ctx.packageManager.getLaunchIntentForPackage(FocusStore.CLAUDE)
                ?: Intent(Intent.ACTION_VIEW, Uri.parse("https://claude.ai"))
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(intent)
            promise.resolve("ok")
        } catch (e: Exception) {
            promise.reject("OPEN", e.message, e)
        }
    }

    @ReactMethod
    fun openAccessibilitySettings(promise: Promise) {
        try {
            // Only refuse while blocking is actually running; if it stopped, let the user fix it.
            if (store.setupDone && FocusAccessibilityService.current() != null && !store.isFree()) {
                promise.reject("LOCKED", "Locked during focus")
                return
            }
            ctx.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            promise.resolve("ok")
        } catch (e: Exception) {
            promise.reject("OPEN", e.message, e)
        }
    }

    @ReactMethod
    fun openHomeSettings(promise: Promise) {
        if (!store.canEdit()) {
            promise.reject("LOCKED", "Only during the free window")
            return
        }
        try {
            val intent = Intent(Settings.ACTION_HOME_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (intent.resolveActivity(ctx.packageManager) != null) {
                ctx.startActivity(intent)
            } else {
                ctx.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            promise.resolve("ok")
        } catch (e: Exception) {
            promise.reject("OPEN", e.message, e)
        }
    }

    // ---- names, cleaning, screen lock -------------------------------------

    /** Gives an app a custom name everywhere in Focus. An empty name restores the original. */
    @ReactMethod
    fun renameApp(pkg: String, name: String, promise: Promise) {
        try {
            val clean = name.trim().take(40)
            val next = store.names.toMutableMap()
            if (clean.isEmpty()) next.remove(pkg) else next[pkg] = clean
            store.names = next
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("RENAME", e.message, e)
        }
    }

    /**
     * Stops apps running in the background and clears Focus's own cache.
     * Android does not let an app clear other apps' caches, so this frees memory instead.
     */
    @ReactMethod
    fun cleanUp(promise: Promise) {
        Thread {
            try {
                val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                val before = availMem(am)
                val launchable = ctx.packageManager
                    .queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
                    .mapNotNull { it.activityInfo?.packageName }
                    .toSet()
                var stopped = 0
                for (p in launchable) {
                    if (p == ctx.packageName) continue
                    try {
                        am.killBackgroundProcesses(p)
                        stopped++
                    } catch (e: Exception) {
                    }
                }
                var cacheBytes = 0L
                listOfNotNull(ctx.cacheDir, ctx.externalCacheDir).forEach { dir ->
                    cacheBytes += sizeOf(dir)
                    dir.listFiles()?.forEach { it.deleteRecursively() }
                }
                System.gc()
                Thread.sleep(900)
                val info = ActivityManager.MemoryInfo()
                am.getMemoryInfo(info)
                val freed = (info.availMem - before).coerceAtLeast(0L)
                val m = Arguments.createMap()
                m.putDouble("freedMb", freed / 1048576.0)
                m.putDouble("cacheMb", cacheBytes / 1048576.0)
                m.putDouble("availMb", info.availMem / 1048576.0)
                m.putDouble("totalMb", info.totalMem / 1048576.0)
                m.putInt("checked", stopped)
                promise.resolve(m)
            } catch (e: Exception) {
                promise.reject("CLEAN", e.message, e)
            }
        }.start()
    }

    /** Turns the screen off. Needs the Focus blocking service (Android 9+). */
    @ReactMethod
    fun lockScreen(promise: Promise) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            promise.reject("UNSUPPORTED", "Needs Android 9 or newer")
            return
        }
        val service = FocusAccessibilityService.current()
        if (service == null) {
            promise.reject("SERVICE_OFF", "Turn on Focus blocking first")
            return
        }
        promise.resolve(service.lockScreen())
    }

    private fun availMem(am: ActivityManager): Long {
        val info = ActivityManager.MemoryInfo()
        am.getMemoryInfo(info)
        return info.availMem
    }

    private fun sizeOf(f: File): Long =
        if (f.isDirectory) (f.listFiles()?.sumOf { sizeOf(it) } ?: 0L) else f.length()

    /** Asks Android not to put Focus to sleep, so blocking keeps running. */
    @ReactMethod
    fun openBatterySettings(promise: Promise) {
        try {
            val i = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx.packageName))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (i.resolveActivity(ctx.packageManager) != null) {
                ctx.startActivity(i)
            } else {
                ctx.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            promise.resolve("ok")
        } catch (e: Exception) {
            promise.reject("OPEN", e.message, e)
        }
    }

    private fun isIgnoringBattery(): Boolean = try {
        val pm = ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
        pm.isIgnoringBatteryOptimizations(ctx.packageName)
    } catch (e: Exception) {
        true
    }

    // Required by NativeEventEmitter.
    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Double) {}

    // ---- helpers ----------------------------------------------------------

    private fun labelFor(pkg: String): String = store.nameFor(
        pkg,
        try {
            val pm = ctx.packageManager
            pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
        } catch (e: PackageManager.NameNotFoundException) {
            pkg
        },
    )

    private fun isDefaultLauncher(): Boolean {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val ri = ctx.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
        return ri?.activityInfo?.packageName == ctx.packageName
    }

    private fun isServiceEnabled(): Boolean {
        val enabled = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        val mine = ComponentName(ctx, FocusAccessibilityService::class.java)
        return enabled.split(':').any { ComponentName.unflattenFromString(it) == mine }
    }

    private fun emit(event: String) {
        try {
            if (ctx.hasActiveReactInstance()) {
                ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(event, null)
            }
        } catch (ignored: Exception) {
        }
    }

    companion object {
        @Volatile
        private var instance: WeakReference<FocusModule>? = null

        fun emitHome() {
            instance?.get()?.emit("focusHome")
        }

        private const val CACHE_PREFS = "focus_cache"

        @Volatile
        private var appCache: List<Pair<String, String>>? = null

        @Volatile
        private var appsDirty = true

        @Volatile
        private var scanning = false

        /** Called when apps are installed, removed or updated. */
        fun invalidateApps() {
            appsDirty = true
            instance?.get()?.emit("focusPackagesChanged")
        }
    }
}
