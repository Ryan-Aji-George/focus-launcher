package com.focuslock

import java.util.Calendar
import java.util.TimeZone

/** Pure rules with no Android dependencies, so they can be unit-tested. */
object LockRules {

    /** True when minute-of-day [m] is inside [start, end). End may be past midnight. */
    fun inWindow(m: Int, start: Int, end: Int): Boolean {
        if (start == end) return false
        return if (start < end) m in start until end else (m >= start || m < end)
    }

    fun minuteOfDay(now: Long, tz: TimeZone = TimeZone.getDefault()): Int {
        val c = Calendar.getInstance(tz)
        c.timeInMillis = now
        return c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE)
    }

    /** Start of the current week: Monday 00:00 local time. */
    fun weekStart(now: Long, tz: TimeZone = TimeZone.getDefault()): Long {
        val c = Calendar.getInstance(tz)
        c.timeInMillis = now
        c.set(Calendar.HOUR_OF_DAY, 0)
        c.set(Calendar.MINUTE, 0)
        c.set(Calendar.SECOND, 0)
        c.set(Calendar.MILLISECOND, 0)
        val daysSinceMonday = (c.get(Calendar.DAY_OF_WEEK) + 5) % 7 // Mon=0 … Sun=6
        c.add(Calendar.DAY_OF_YEAR, -daysSinceMonday)
        return c.timeInMillis
    }

    /** Emergency unlocks used this week, counting only those after a manual reset. */
    fun usedThisWeek(times: List<Long>, now: Long, resetAt: Long, tz: TimeZone = TimeZone.getDefault()): Int {
        val from = maxOf(weekStart(now, tz), resetAt)
        return times.count { it in from..now }
    }

    fun left(limit: Int, used: Int): Int = (limit - used).coerceAtLeast(0)

    fun fmt(min: Int): String {
        val t = ((min % 1440) + 1440) % 1440
        val h = t / 60
        val ap = if (h >= 12) "PM" else "AM"
        val hh = if (h % 12 == 0) 12 else h % 12
        return "%d:%02d %s".format(hh, t % 60, ap)
    }

    fun fmtDuration(mins: Int): String {
        val h = mins / 60
        val m = mins % 60
        return if (h == 0) "${m}m" else "${h}h %02dm".format(m)
    }

    fun minutesUntil(now: Int, target: Int): Int = ((target - now) % 1440 + 1440) % 1440
}
