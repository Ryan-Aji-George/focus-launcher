package com.focuslock

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/** Every rule lives here, shared by the blocker service, the block screen and the app. */
class LockStore(context: Context) {

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    var setupDone: Boolean
        get() = prefs.getBoolean("setup_done", false)
        set(v) = prefs.edit().putBoolean("setup_done", v).apply()

    var startMin: Int
        get() = prefs.getInt("start_min", 21 * 60 + 30)
        set(v) = prefs.edit().putInt("start_min", v).apply()

    var endMin: Int
        get() = prefs.getInt("end_min", 0)
        set(v) = prefs.edit().putInt("end_min", v).apply()

    var allowed: Set<String>
        get() = prefs.getStringSet("allowed", null)?.toSet() ?: DEFAULT_ALLOWED
        set(v) = prefs.edit().putStringSet("allowed", HashSet(v)).apply()

    var weeklyLimit: Int
        get() = prefs.getInt("weekly_limit", 3).coerceIn(0, 7)
        set(v) = prefs.edit().putInt("weekly_limit", v.coerceIn(0, 7)).apply()

    var emergencyMinutes: Int
        get() = prefs.getInt("emergency_minutes", 15).coerceIn(1, 120)
        set(v) = prefs.edit().putInt("emergency_minutes", v).apply()

    var emergencyUntil: Long
        get() = prefs.getLong("emergency_until", 0L)
        set(v) {
            prefs.edit().putLong("emergency_until", v).commit()
        }

    var resetAt: Long
        get() = prefs.getLong("reset_at", 0L)
        set(v) = prefs.edit().putLong("reset_at", v).apply()

    /** Emergency log, newest last: (time, reason). */
    val log: List<Pair<Long, String>>
        get() = try {
            val a = JSONArray(prefs.getString("log", "[]"))
            (0 until a.length()).map { i ->
                val o = a.getJSONObject(i)
                o.getLong("t") to o.optString("r", "")
            }
        } catch (e: Exception) {
            emptyList()
        }

    private fun appendLog(t: Long, reason: String) {
        val list = (log + (t to reason)).takeLast(60)
        val a = JSONArray()
        list.forEach { (time, r) -> a.put(JSONObject().put("t", time).put("r", r)) }
        prefs.edit().putString("log", a.toString()).commit()
    }

    fun isFree(now: Long = System.currentTimeMillis()): Boolean =
        LockRules.inWindow(LockRules.minuteOfDay(now), startMin, endMin)

    fun emergencyActive(now: Long = System.currentTimeMillis()): Boolean = now < emergencyUntil

    /** Blocking is on: setup finished, outside the free window, no emergency running. */
    fun focusActive(now: Long = System.currentTimeMillis()): Boolean =
        setupDone && !isFree(now) && !emergencyActive(now)

    fun canEdit(now: Long = System.currentTimeMillis()): Boolean = !setupDone || isFree(now)

    fun usedThisWeek(now: Long = System.currentTimeMillis()): Int =
        LockRules.usedThisWeek(log.map { it.first }, now, resetAt)

    fun emergencyLeft(now: Long = System.currentTimeMillis()): Int =
        LockRules.left(weeklyLimit, usedThisWeek(now))

    /** Starts an emergency unlock if one is left. Returns false otherwise. */
    @Synchronized
    fun startEmergency(reason: String, now: Long = System.currentTimeMillis()): Boolean {
        if (emergencyActive(now)) return true
        if (emergencyLeft(now) <= 0) return false
        appendLog(now, reason)
        emergencyUntil = now + emergencyMinutes * 60_000L
        return true
    }

    fun endEmergency() {
        emergencyUntil = 0L
    }

    fun isAllowed(pkg: String, own: String): Boolean =
        pkg == own || pkg in ALWAYS_ALLOWED || (pkg in allowed && pkg !in NEVER_ALLOWED)

    companion object {
        const val PREFS = "focus_lock_rules"

        val DEFAULT_ALLOWED = setOf(
            "com.ubercab",                 // Uber
            "com.rapido.passenger",        // Rapido
            "com.google.android.dialer",   // Google Phone
            "com.whatsapp",                // WhatsApp
            "com.phonepe.app",             // PhonePe
            "com.nothing.smartcenter",     // Nothing X
            "com.google.android.keep",     // Keep Notes
        )

        /** Never blocked: calls, alarms, system screens and pickers that allowed apps open. */
        val ALWAYS_ALLOWED = setOf(
            "android",
            "com.android.systemui",
            "com.android.phone",
            "com.android.server.telecom",
            "com.android.emergency",
            "com.google.android.dialer",
            "com.android.dialer",
            "com.android.incallui",
            "com.google.android.contacts",
            "com.android.contacts",
            "com.google.android.deskclock",
            "com.android.deskclock",
            "com.google.android.permissioncontroller",
            "com.android.permissioncontroller",
            "com.android.intentresolver",
            "com.google.android.gms",
            "com.google.android.documentsui",
            "com.android.documentsui",
            "com.google.android.providers.media.module",
            "com.android.providers.media.module",
        )

        /** Can never be allowed: they would switch the blocker off or install distractions. */
        val NEVER_ALLOWED = setOf(
            "com.android.settings",
            "com.android.vending",
            "com.google.android.packageinstaller",
            "com.android.packageinstaller",
        )

        /**
         * Allowed only when an allowed app opens them (payment pages, in-app browser tabs,
         * update and review sheets), until you go back home, for up to 10 minutes.
         */
        val HANDOFF = setOf(
            "com.android.chrome",
            "com.google.android.apps.chrome",
            "com.android.vending",
            "com.google.android.apps.nbu.paisa.user", // Google Pay
            "net.one97.paytm",                        // Paytm
            "in.org.npci.upiapp",                     // BHIM
        )

        const val HANDOFF_MS = 10 * 60_000L
    }
}
