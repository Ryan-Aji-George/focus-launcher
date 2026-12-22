package com.focuslock

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class LockRulesTest {
    private val ist = TimeZone.getTimeZone("Asia/Kolkata")

    private fun at(y: Int, mo: Int, d: Int, h: Int, mi: Int): Long {
        val c = Calendar.getInstance(ist)
        c.clear()
        c.set(y, mo - 1, d, h, mi)
        return c.timeInMillis
    }

    @Test
    fun windowAcrossMidnight() {
        val s = 21 * 60 + 30
        assertFalse(LockRules.inWindow(15 * 60 + 42, s, 0))
        assertFalse(LockRules.inWindow(21 * 60 + 29, s, 0))
        assertTrue(LockRules.inWindow(21 * 60 + 30, s, 0))
        assertTrue(LockRules.inWindow(23 * 60 + 59, s, 0))
        assertFalse(LockRules.inWindow(0, s, 0))
        assertTrue(LockRules.inWindow(30, 22 * 60, 90))
        assertFalse(LockRules.inWindow(90, 22 * 60, 90))
        assertFalse(LockRules.inWindow(600, 600, 600))
    }

    @Test
    fun windowEveryMinute() {
        val s = 21 * 60 + 30
        for (m in 0 until 1440) assertEquals(m >= s, LockRules.inWindow(m, s, 0))
    }

    @Test
    fun weekStartsMonday() {
        // Tue 22 Dec 2026 20:00 -> Mon 21 Dec 2026 00:00
        assertEquals(at(2026, 12, 21, 0, 0), LockRules.weekStart(at(2026, 12, 22, 20, 0), ist))
        // Sunday belongs to the week that started the Monday before
        assertEquals(at(2026, 12, 21, 0, 0), LockRules.weekStart(at(2026, 12, 27, 23, 59), ist))
        // Monday 00:00 starts a new week
        assertEquals(at(2026, 12, 28, 0, 0), LockRules.weekStart(at(2026, 12, 28, 0, 0), ist))
        // Across a year boundary
        assertEquals(at(2026, 12, 28, 0, 0), LockRules.weekStart(at(2027, 1, 2, 10, 0), ist))
    }

    @Test
    fun quotaCountsThisWeekAndResets() {
        val now = at(2026, 12, 23, 12, 0) // Wednesday
        val times = listOf(
            at(2026, 12, 20, 9, 0),  // last Sunday: previous week
            at(2026, 12, 21, 8, 0),  // Monday
            at(2026, 12, 22, 18, 0), // Tuesday
        )
        assertEquals(2, LockRules.usedThisWeek(times, now, 0L, ist))
        assertEquals(1, LockRules.left(3, 2))
        assertEquals(0, LockRules.left(2, 2))
        assertEquals(0, LockRules.left(1, 2))
        // A reset on Tuesday 12:00 only counts later unlocks
        assertEquals(1, LockRules.usedThisWeek(times, now, at(2026, 12, 22, 12, 0), ist))
        // Next Monday everything is fresh
        assertEquals(0, LockRules.usedThisWeek(times, at(2026, 12, 28, 0, 1), 0L, ist))
    }

    @Test
    fun formatting() {
        assertEquals("9:30 PM", LockRules.fmt(21 * 60 + 30))
        assertEquals("12:00 AM", LockRules.fmt(0))
        assertEquals("12:05 PM", LockRules.fmt(12 * 60 + 5))
        assertEquals("5h 48m", LockRules.fmtDuration(348))
        assertEquals("7m", LockRules.fmtDuration(7))
        assertEquals(348, LockRules.minutesUntil(15 * 60 + 42, 21 * 60 + 30))
        assertEquals(1350, LockRules.minutesUntil(23 * 60, 21 * 60 + 30))
    }
}
