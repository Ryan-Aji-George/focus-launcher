package com.focuslauncher

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject
import java.util.Calendar

/**
 * Single source of truth for every rule. The launcher UI, the accessibility
 * blocker and the block screen all read from here, so they never disagree.
 */
class FocusStore(context: Context) {

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    var blocked: Set<String>
        get() = prefs.getStringSet(K_BLOCKED, null)?.toSet() ?: DEFAULT_BLOCKED
        set(v) = prefs.edit().putStringSet(K_BLOCKED, HashSet(v)).apply()

    var home: List<String>
        get() = (prefs.getString(K_HOME, "") ?: "").split('\n').filter { it.isNotBlank() }
        set(v) = prefs.edit().putString(K_HOME, v.joinToString("\n")).apply()

    var ytShorts: Boolean
        get() = prefs.getBoolean(K_YT_SHORTS, true)
        set(v) = prefs.edit().putBoolean(K_YT_SHORTS, v).apply()

    var ytSubs: Boolean
        get() = prefs.getBoolean(K_YT_SUBS, true)
        set(v) = prefs.edit().putBoolean(K_YT_SUBS, v).apply()

    var ytLibrary: Boolean
        get() = prefs.getBoolean(K_YT_LIBRARY, true)
        set(v) = prefs.edit().putBoolean(K_YT_LIBRARY, v).apply()

    var drive: String
        get() = prefs.getString(K_DRIVE, "") ?: ""
        set(v) = prefs.edit().putString(K_DRIVE, v).apply()

    var startMin: Int
        get() = prefs.getInt(K_START, 21 * 60 + 30)
        set(v) = prefs.edit().putInt(K_START, v).apply()

    var endMin: Int
        get() = prefs.getInt(K_END, 0)
        set(v) = prefs.edit().putInt(K_END, v).apply()

    /** Custom names the user gave apps (package -> name). */
    var names: Map<String, String>
        get() {
            val raw = prefs.getString(K_NAMES, null) ?: return emptyMap()
            return try {
                val o = JSONObject(raw)
                o.keys().asSequence().associateWith { o.optString(it) }.filterValues { it.isNotBlank() }
            } catch (e: Exception) {
                emptyMap()
            }
        }
        set(v) = prefs.edit().putString(K_NAMES, JSONObject(v as Map<*, *>).toString()).apply()

    fun nameFor(pkg: String, fallback: String): String = names[pkg] ?: fallback

    var setupDone: Boolean
        get() = prefs.getBoolean(K_SETUP, false)
        set(v) = prefs.edit().putBoolean(K_SETUP, v).apply()

    fun isFree(now: Calendar = Calendar.getInstance()): Boolean {
        val m = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
        return inWindow(m, startMin, endMin)
    }

    /** Rules can change before setup is finished, or inside the free window. */
    fun canEdit(): Boolean = BuildConfig.UNLOCKED || !setupDone || isFree()

    /** Should this package be closed right now? */
    fun shouldBlock(pkg: String, ownPackage: String): Boolean {
        if (BuildConfig.UNLOCKED) return false // unlocked version: nothing is ever blocked
        if (pkg == ownPackage || pkg in NEVER_BLOCK) return false
        if (pkg in SETTINGS_PACKAGES) {
            // Android Settings stays usable during setup and in the free window,
            // so the home app can be switched then and only then.
            return pkg in blocked && setupDone && !isFree()
        }
        return pkg in blocked
    }

    companion object {
        const val PREFS = "focus_rules"
        private const val K_BLOCKED = "blocked"
        private const val K_HOME = "home"
        private const val K_YT_SHORTS = "yt_shorts"
        private const val K_YT_SUBS = "yt_subs"
        private const val K_YT_LIBRARY = "yt_library"
        private const val K_DRIVE = "drive"
        private const val K_START = "start_min"
        private const val K_END = "end_min"
        private const val K_SETUP = "setup_done"
        private const val K_NAMES = "names"

        const val CLAUDE = "com.anthropic.claude"
        const val YOUTUBE = "com.google.android.youtube"

        val SETTINGS_PACKAGES = setOf("com.android.settings")

        /** Never blocked, whatever the list says, so the device stays usable. */
        val NEVER_BLOCK = setOf(
            "android",
            "com.android.systemui",
            "com.android.phone",
            "com.android.dialer",
            "com.samsung.android.dialer",
            "com.samsung.android.incallui",
            "com.android.emergency",
            CLAUDE,
        )

        val DEFAULT_BLOCKED = setOf(
            "com.android.vending",              // Play Store
            "com.sec.android.app.samsungapps",  // Galaxy Store
            "com.android.settings",             // Android Settings (only during focus)
        )

        /** True when minute-of-day [m] is inside [start, end). End may be past midnight. */
        fun inWindow(m: Int, start: Int, end: Int): Boolean {
            if (start == end) return false
            return if (start < end) m in start until end else (m >= start || m < end)
        }

        fun fmt(min: Int): String {
            val t = ((min % 1440) + 1440) % 1440
            val h = t / 60
            val ap = if (h >= 12) "PM" else "AM"
            val hh = if (h % 12 == 0) 12 else h % 12
            return "%d:%02d %s".format(hh, t % 60, ap)
        }
    }
}
