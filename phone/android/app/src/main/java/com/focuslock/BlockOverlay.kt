package com.focuslock

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import android.view.animation.LinearInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Calendar

/**
 * The full-screen block screen shown over the home screen during focus. It sits
 * above apps but below the status bar, notifications, incoming calls, the power
 * menu and the lock screen, so none of those are ever covered.
 */
class BlockOverlay(private val svc: LockService) {

    private val ctx: Context = svc
    private val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private val main = Handler(Looper.getMainLooper())
    private val store get() = svc.store

    private var root: FrameLayout? = null
    private var removing = false
    private var reason: String? = null

    private lateinit var homePanel: View
    private lateinit var emergencyPanel: FrameLayout
    private lateinit var clockText: TextView
    private lateinit var ampmText: TextView
    private lateinit var dateText: TextView
    private lateinit var statusText: TextView
    private lateinit var appsBox: LinearLayout
    private lateinit var leftText: TextView
    private lateinit var toast: TextView

    val isShown: Boolean get() = root != null && !removing

    fun canDraw(): Boolean = Settings.canDrawOverlays(ctx)

    // ---- show / hide ----------------------------------------------------------

    @SuppressLint("RtlHardcoded")
    fun show(blockedLabel: String?) {
        if (!canDraw()) return
        val existing = root
        if (existing != null) {
            if (removing) {
                removing = false
                existing.animate().cancel()
                existing.animate().alpha(1f).setDuration(160).start()
            }
            refresh()
            if (blockedLabel != null) flash("$blockedLabel is blocked")
            return
        }
        val view = build()
        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
            PixelFormat.TRANSLUCENT,
        )
        lp.gravity = Gravity.TOP or Gravity.LEFT
        lp.title = "FocusLockOverlay"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        try {
            wm.addView(view, lp)
        } catch (e: Exception) {
            Log.w(TAG, "overlay add failed: ${e.message}")
            return
        }
        root = view
        removing = false
        refresh()
        view.alpha = 0f
        homePanel.translationY = dp(18f)
        view.animate().alpha(1f).setDuration(220).setInterpolator(DecelerateInterpolator()).start()
        homePanel.animate().translationY(0f).setDuration(320).setInterpolator(DecelerateInterpolator(2f)).start()
        main.removeCallbacks(ticker)
        main.postDelayed(ticker, 15_000)
        Log.i(TAG, "overlay shown")
        if (blockedLabel != null) flash("$blockedLabel is blocked")
        logTargets()
    }

    fun hide(animated: Boolean) {
        val view = root ?: return
        if (removing && animated) return
        main.removeCallbacks(ticker)
        val finish = Runnable {
            openingAnim?.cancel()
            openingAnim = null
            try {
                wm.removeView(view)
            } catch (e: Exception) {
            }
            if (root === view) root = null
            removing = false
            Log.i(TAG, "overlay hidden")
        }
        if (!animated) {
            view.animate().cancel()
            finish.run()
            return
        }
        removing = true
        view.animate().alpha(0f).setDuration(140).withEndAction {
            if (removing) finish.run()
        }.start()
    }

    private val ticker = object : Runnable {
        override fun run() {
            if (root == null) return
            refresh()
            main.postDelayed(this, 15_000)
        }
    }

    /** Updates the clock, status line, allowed apps and emergency count. */
    fun refresh() {
        if (root == null) return
        val now = System.currentTimeMillis()
        val c = Calendar.getInstance()
        val h = c.get(Calendar.HOUR_OF_DAY)
        clockText.text = "%d:%02d".format(if (h % 12 == 0) 12 else h % 12, c.get(Calendar.MINUTE))
        ampmText.text = if (h >= 12) "PM" else "AM"
        dateText.text = String.format(
            "%tA, %<te %<tB",
            c,
        )
        val m = LockRules.minuteOfDay(now)
        statusText.text = LockRules.fmtDuration(LockRules.minutesUntil(m, store.startMin)) + " of focus left"
        val left = store.emergencyLeft(now)
        leftText.text = if (store.weeklyLimit == 0) "off" else "$left left this week"
        fillApps()
    }

    // ---- building ---------------------------------------------------------------

    private fun build(): FrameLayout {
        appsKey = "" // a fresh screen always fills its app list
        // The outer window is clear behind the status bar, so its time and battery
        // icons stay readable in whatever colour the home screen asked for.
        val outer = FrameLayout(ctx)
        outer.isClickable = true // swallow touches so nothing behind can be used
        val r = FrameLayout(ctx)
        r.setBackgroundColor(BG)
        r.isClickable = true
        val rlp = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT)
        rlp.topMargin = statusBar()
        outer.addView(r, rlp)
        body = r

        val scroll = ScrollView(ctx)
        scroll.isFillViewport = true
        scroll.isVerticalScrollBarEnabled = false
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.setPadding(dpi(28f), dpi(28f), dpi(28f), navBar() + dpi(24f))

        val head = LinearLayout(ctx)
        head.orientation = LinearLayout.HORIZONTAL
        head.gravity = Gravity.CENTER_VERTICAL
        val dot = View(ctx)
        dot.background = round(TEXT, 3f)
        head.addView(dot, LinearLayout.LayoutParams(dpi(6f), dpi(6f)))
        head.addView(label("FOCUS").apply { setPadding(dpi(10f), 0, 0, 0) })
        col.addView(head)

        val clockRow = LinearLayout(ctx)
        clockRow.orientation = LinearLayout.HORIZONTAL
        clockRow.gravity = Gravity.BOTTOM
        clockText = text(76f, TEXT, "sans-serif-thin")
        clockText.includeFontPadding = false
        clockText.letterSpacing = -0.02f
        ampmText = text(16f, MUTED, "sans-serif-light")
        ampmText.setPadding(dpi(10f), 0, 0, dpi(12f))
        clockRow.addView(clockText)
        clockRow.addView(ampmText)
        col.addView(clockRow, margins(top = 36f))
        dateText = text(16f, SOFT, "sans-serif-light")
        col.addView(dateText, margins(top = 6f))
        statusText = text(14f, MUTED, "sans-serif")
        col.addView(statusText, margins(top = 6f))

        col.addView(label("ALLOWED"), margins(top = 44f))
        appsBox = LinearLayout(ctx)
        appsBox.orientation = LinearLayout.VERTICAL
        col.addView(appsBox, margins(top = 10f))

        col.addView(View(ctx), LinearLayout.LayoutParams(1, 0, 1f)) // spacer

        val bottom = LinearLayout(ctx)
        bottom.orientation = LinearLayout.HORIZONTAL
        bottom.gravity = Gravity.CENTER_VERTICAL
        val emergency = pill("Emergency", solid = false)
        emergency.tag = "emergency"
        emergency.pressable { openEmergency() }
        bottom.addView(emergency)
        leftText = text(13f, MUTED, "sans-serif")
        leftText.setPadding(dpi(14f), 0, 0, 0)
        bottom.addView(leftText)
        col.addView(bottom, margins(top = 32f))

        scroll.addView(col, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        homePanel = scroll
        r.addView(scroll, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))

        emergencyPanel = FrameLayout(ctx)
        emergencyPanel.setBackgroundColor(BG)
        emergencyPanel.visibility = View.GONE
        emergencyPanel.isClickable = true
        r.addView(emergencyPanel, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))

        toast = text(14f, TEXT, "sans-serif")
        toast.background = round(RAISED, 999f, BORDER)
        toast.setPadding(dpi(18f), dpi(10f), dpi(18f), dpi(10f))
        toast.alpha = 0f
        val tlp = FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT)
        tlp.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
        tlp.topMargin = dpi(14f)
        r.addView(toast, tlp)

        opening = FrameLayout(ctx)
        opening.setBackgroundColor(BG)
        opening.visibility = View.GONE
        opening.isClickable = true
        val ocol = LinearLayout(ctx)
        ocol.orientation = LinearLayout.VERTICAL
        ocol.gravity = Gravity.CENTER_HORIZONTAL
        openingName = text(28f, TEXT, "sans-serif-light")
        openingName.gravity = Gravity.CENTER
        ocol.addView(openingName)
        val track = FrameLayout(ctx)
        track.setBackgroundColor(HAIR)
        track.clipChildren = true
        openingBar = View(ctx)
        openingBar.setBackgroundColor(TEXT)
        track.addView(openingBar, FrameLayout.LayoutParams(dpi(38f), dpi(2f)))
        ocol.addView(track, LinearLayout.LayoutParams(dpi(120f), dpi(2f)).apply { topMargin = dpi(22f) })
        val olp = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT)
        olp.gravity = Gravity.CENTER
        opening.addView(ocol, olp)
        r.addView(opening, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        return outer
    }

    // ---- opening an allowed app -------------------------------------------------

    private lateinit var body: FrameLayout
    private lateinit var opening: FrameLayout
    private lateinit var openingName: TextView
    private lateinit var openingBar: View
    private var openingAnim: ValueAnimator? = null

    /** Shows "Opening <app>" with a gliding line until the app is on screen. */
    fun showOpening(name: String) {
        if (root == null) return
        openingName.text = name
        opening.alpha = 0f
        opening.visibility = View.VISIBLE
        opening.animate().alpha(1f).setDuration(160).start()
        openingAnim?.cancel()
        openingAnim = ValueAnimator.ofFloat(-dp(38f), dp(120f)).apply {
            duration = 900
            repeatCount = ValueAnimator.INFINITE
            interpolator = android.view.animation.AccelerateDecelerateInterpolator()
            addUpdateListener { openingBar.translationX = it.animatedValue as Float }
            start()
        }
    }

    /** The app never came up: go back to the block screen. */
    fun endOpening() {
        if (root == null) return
        openingAnim?.cancel()
        openingAnim = null
        if (opening.visibility == View.VISIBLE) {
            opening.animate().alpha(0f).setDuration(160).withEndAction { opening.visibility = View.GONE }.start()
        }
    }

    private var appsKey = ""

    private fun fillApps() {
        val apps = svc.allowedApps()
        val key = apps.joinToString("|") { it.first + "=" + it.second }
        if (key == appsKey) return
        appsKey = key
        appsBox.removeAllViews()
        if (apps.isEmpty()) {
            appsBox.addView(text(15f, MUTED, "sans-serif-light").apply { text = "None installed" })
            return
        }
        apps.forEach { (pkg, name) ->
            val line = View(ctx)
            line.setBackgroundColor(BORDER)
            appsBox.addView(line, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 1))
            val row = text(21f, TEXT, "sans-serif-light")
            row.text = name
            row.setSingleLine()
            row.setPadding(0, dpi(14f), 0, dpi(14f))
            row.minHeight = dpi(54f)
            row.gravity = Gravity.CENTER_VERTICAL
            row.tag = "app:$pkg"
            row.pressable {
                svc.openAllowed(pkg)
            }
            appsBox.addView(row, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
    }

    // ---- emergency flow -------------------------------------------------------

    private fun openEmergency() {
        reason = null
        if (store.weeklyLimit == 0 || store.emergencyLeft() <= 0) showNoneLeft() else showConfirm()
    }

    private fun showPanel(content: View) {
        emergencyPanel.removeAllViews()
        val scroll = ScrollView(ctx)
        scroll.isFillViewport = true
        val wrap = FrameLayout(ctx)
        wrap.setPadding(dpi(28f), dpi(24f), dpi(28f), navBar() + dpi(24f))
        val lp = FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT)
        lp.gravity = Gravity.CENTER_VERTICAL
        wrap.addView(content, lp)
        scroll.addView(wrap, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        emergencyPanel.addView(scroll)
        if (emergencyPanel.visibility != View.VISIBLE) {
            emergencyPanel.alpha = 0f
            emergencyPanel.visibility = View.VISIBLE
            emergencyPanel.animate().alpha(1f).setDuration(200).start()
            homePanel.animate().alpha(0f).setDuration(160).start()
        }
        content.alpha = 0f
        content.translationY = dp(14f)
        content.animate().alpha(1f).translationY(0f).setDuration(260).setInterpolator(DecelerateInterpolator(2f)).start()
        logTargets()
    }

    private fun closePanel() {
        homePanel.animate().alpha(1f).setDuration(200).start()
        emergencyPanel.animate().alpha(0f).setDuration(160).withEndAction {
            emergencyPanel.visibility = View.GONE
            emergencyPanel.removeAllViews()
        }.start()
        refresh()
        logTargets()
    }

    private fun showConfirm() {
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.addView(label("EMERGENCY"))
        col.addView(text(26f, TEXT, "sans-serif-light").apply {
            text = "Unlock your phone for ${store.emergencyMinutes} minutes?"
        }, margins(top = 14f))
        val left = store.emergencyLeft()
        col.addView(text(14f, MUTED, "sans-serif").apply {
            text = "$left of ${store.weeklyLimit} left this week"
        }, margins(top = 10f))
        val row = LinearLayout(ctx)
        row.orientation = LinearLayout.HORIZONTAL
        val cancel = pill("Cancel", solid = false).apply { tag = "cancel" }
        cancel.pressable { closePanel() }
        val go = pill("Continue", solid = true).apply { tag = "continue" }
        go.pressable { showReason() }
        row.addView(cancel)
        row.addView(go, margins(left = 10f))
        col.addView(row, margins(top = 30f))
        showPanel(col)
        Log.i(TAG, "emergency confirm left=$left")
    }

    private fun showReason() {
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.addView(label("WHAT IS IT FOR?"))
        val chips = ArrayList<TextView>()
        val holdBox = FrameLayout(ctx)
        val rows = listOf(listOf("Ride", "Payment", "Call"), listOf("Work", "Other"))
        rows.forEachIndexed { i, names ->
            val row = LinearLayout(ctx)
            row.orientation = LinearLayout.HORIZONTAL
            names.forEachIndexed { j, n ->
                val chip = pill(n, solid = false)
                chip.tag = "reason:$n"
                chips.add(chip)
                chip.pressable {
                    reason = n
                    chips.forEach { c -> styleChip(c, c === chip) }
                    holdBox.animate().alpha(1f).setDuration(180).start()
                    holdBox.isEnabled = true
                }
                row.addView(chip, if (j == 0) margins() else margins(left = 8f))
            }
            col.addView(row, margins(top = if (i == 0) 16f else 8f))
        }

        // Press and hold for 2.5 s; letting go early resets it.
        holdBox.background = round(Color.TRANSPARENT, 28f, BORDER)
        holdBox.clipToOutline = true
        holdBox.outlineProvider = android.view.ViewOutlineProvider.BACKGROUND
        val fill = View(ctx)
        fill.background = round(TEXT, 28f)
        fill.pivotX = 0f
        fill.scaleX = 0f
        holdBox.addView(fill, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        val holdText = text(16f, TEXT, "sans-serif-medium")
        holdText.text = "Hold to unlock"
        holdText.gravity = Gravity.CENTER
        holdBox.addView(holdText, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        holdBox.alpha = 0.35f
        holdBox.isEnabled = false
        holdBox.tag = "hold"
        var anim: ValueAnimator? = null
        var done = false
        holdBox.setOnTouchListener { v, e ->
            if (!v.isEnabled || reason == null || done) return@setOnTouchListener true
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    anim?.cancel()
                    anim = ValueAnimator.ofFloat(fill.scaleX, 1f).apply {
                        duration = ((1f - fill.scaleX) * HOLD_MS).toLong().coerceAtLeast(1)
                        interpolator = LinearInterpolator()
                        addUpdateListener {
                            val p = it.animatedValue as Float
                            fill.scaleX = p
                            holdText.setTextColor(if (p > 0.5f) BG else TEXT)
                            if (p >= 1f && !done) {
                                done = true
                                v.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                                holdText.text = "Unlocked"
                                main.postDelayed({ svc.startEmergency(reason ?: "Other") }, 220)
                            }
                        }
                        start()
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    if (!done) {
                        anim?.cancel()
                        anim = ValueAnimator.ofFloat(fill.scaleX, 0f).apply {
                            duration = 220
                            interpolator = DecelerateInterpolator()
                            addUpdateListener {
                                val p = it.animatedValue as Float
                                fill.scaleX = p
                                holdText.setTextColor(if (p > 0.5f) BG else TEXT)
                            }
                            start()
                        }
                    }
                }
            }
            true
        }
        col.addView(holdBox, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dpi(56f)).apply { topMargin = dpi(30f) })
        val cancel = text(15f, MUTED, "sans-serif")
        cancel.text = "Cancel"
        cancel.setPadding(0, dpi(16f), dpi(16f), dpi(16f))
        cancel.tag = "cancel"
        cancel.pressable { closePanel() }
        col.addView(cancel, margins(top = 8f))
        showPanel(col)
    }

    private fun showNoneLeft() {
        val col = LinearLayout(ctx)
        col.orientation = LinearLayout.VERTICAL
        col.addView(label("EMERGENCY"))
        col.addView(text(26f, TEXT, "sans-serif-light").apply {
            text = if (store.weeklyLimit == 0) "Emergency unlocks are off" else "No emergency unlocks left"
        }, margins(top = 14f))
        col.addView(text(14f, MUTED, "sans-serif").apply {
            text = "Resets Monday. Calls always work."
        }, margins(top = 10f))
        val back = pill("Back", solid = true).apply { tag = "back" }
        back.pressable { closePanel() }
        col.addView(back, margins(top = 30f))
        showPanel(col)
        Log.i(TAG, "emergency none-left")
    }

    fun resetPanels() {
        if (root == null) return
        if (emergencyPanel.visibility == View.VISIBLE) {
            emergencyPanel.visibility = View.GONE
            emergencyPanel.removeAllViews()
            homePanel.alpha = 1f
        }
    }

    /** A short message at the top, e.g. "Instagram is blocked". */
    fun flash(msg: String) {
        if (root == null) return
        toast.text = msg
        toast.animate().cancel()
        toast.translationY = -dp(8f)
        toast.animate().alpha(1f).translationY(0f).setDuration(220).withEndAction {
            toast.animate().alpha(0f).setStartDelay(1800).setDuration(260).start()
        }.start()
    }

    // ---- small view helpers -------------------------------------------------

    private fun dp(v: Float): Float = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, ctx.resources.displayMetrics)
    private fun dpi(v: Float): Int = dp(v).toInt()

    private fun statusBar(): Int = sysDimen("status_bar_height", 24f)
    private fun navBar(): Int = sysDimen("navigation_bar_height", 48f)

    @SuppressLint("DiscouragedApi", "InternalInsetResource")
    private fun sysDimen(name: String, fallback: Float): Int {
        val id = ctx.resources.getIdentifier(name, "dimen", "android")
        return if (id > 0) ctx.resources.getDimensionPixelSize(id) else dpi(fallback)
    }

    private fun text(sp: Float, color: Int, family: String): TextView {
        val t = TextView(ctx)
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        t.setTextColor(color)
        t.typeface = Typeface.create(family, Typeface.NORMAL)
        return t
    }

    private fun label(s: String): TextView {
        val t = text(11f, MUTED, "sans-serif-medium")
        t.text = s
        t.letterSpacing = 0.2f
        return t
    }

    private fun round(color: Int, radiusDp: Float, stroke: Int? = null): GradientDrawable {
        val g = GradientDrawable()
        g.setColor(color)
        g.cornerRadius = dp(radiusDp)
        if (stroke != null) g.setStroke(dpi(1f), stroke)
        return g
    }

    private fun pill(s: String, solid: Boolean): TextView {
        val t = text(15f, if (solid) BG else TEXT, "sans-serif-medium")
        t.text = s
        t.gravity = Gravity.CENTER
        t.setPadding(dpi(20f), dpi(12f), dpi(20f), dpi(12f))
        t.minHeight = dpi(46f)
        t.background = if (solid) round(TEXT, 999f) else round(Color.TRANSPARENT, 999f, BORDER)
        return t
    }

    private fun styleChip(c: TextView, on: Boolean) {
        c.background = if (on) round(TEXT, 999f) else round(Color.TRANSPARENT, 999f, BORDER)
        c.setTextColor(if (on) BG else TEXT)
        c.animate().scaleX(if (on) 1.04f else 1f).scaleY(if (on) 1.04f else 1f).setDuration(160).start()
    }

    private fun margins(top: Float = 0f, left: Float = 0f): LinearLayout.LayoutParams {
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        lp.topMargin = dpi(top)
        lp.leftMargin = dpi(left)
        return lp
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun View.pressable(onTap: () -> Unit) {
        isClickable = true
        isFocusable = true
        setOnClickListener {
            it.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
            onTap()
        }
        setOnTouchListener { v, e ->
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> v.animate().scaleX(0.96f).scaleY(0.96f).alpha(0.7f).setDuration(90).start()
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL ->
                    v.animate().scaleX(1f).scaleY(1f).alpha(1f).setDuration(180).start()
            }
            false // let the normal click handling run
        }
    }

    /** Logs where each tappable item is, so the automatic device test can tap it. */
    private fun logTargets() {
        main.postDelayed({
            val r = root ?: return@postDelayed
            fun walk(v: View) {
                val tag = v.tag
                if (tag is String && v.isShown) {
                    val loc = IntArray(2)
                    v.getLocationOnScreen(loc)
                    Log.i(TAG, "ui $tag ${loc[0] + v.width / 2} ${loc[1] + v.height / 2}")
                }
                if (v is ViewGroup) for (i in 0 until v.childCount) walk(v.getChildAt(i))
            }
            walk(r)
        }, 450)
    }

    companion object {
        const val TAG = "FocusLock"
        private const val HOLD_MS = 2500f
        private val BG = Color.parseColor("#0A0A0B")
        private val RAISED = Color.parseColor("#17171A")
        private val BORDER = Color.parseColor("#2A2A2E")
        private val HAIR = Color.parseColor("#1C1C1F")
        private val TEXT = Color.parseColor("#F4F4F2")
        private val SOFT = Color.parseColor("#C7C7C2")
        private val MUTED = Color.parseColor("#85857F")

        /** Opens an allowed app from the block screen. */
        fun launchIntent(ctx: Context, pkg: String): Intent? =
            ctx.packageManager.getLaunchIntentForPackage(pkg)?.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED,
            )
    }
}
