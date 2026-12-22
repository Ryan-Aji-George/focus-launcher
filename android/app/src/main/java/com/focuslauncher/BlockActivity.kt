package com.focuslauncher

import android.animation.ObjectAnimator
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Full-screen "X is blocked" card. Shown by the accessibility blocker and by the
 * launcher itself. Leaving it always goes back to the Focus home screen.
 */
class BlockActivity : Activity() {

    private lateinit var title: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = BG
        window.navigationBarColor = BG
        setContentView(build())
        bind(intent)
        animateIn()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        bind(intent)
        shake()
    }

    @Deprecated("Back always returns home")
    override fun onBackPressed() {
        goHome()
    }

    private var card: View? = null
    private var windowLine: TextView? = null

    private fun dp(v: Float): Int = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics).toInt()

    private fun build(): View {
        val root = FrameLayout(this)
        root.setBackgroundColor(BG)

        val box = LinearLayout(this)
        box.orientation = LinearLayout.VERTICAL
        box.setPadding(dp(36f), dp(36f), dp(36f), dp(36f))
        box.background = GradientDrawable().apply {
            setColor(CARD)
            cornerRadius = dp(24f).toFloat()
            setStroke(dp(1f), BORDER)
        }

        val kicker = TextView(this).apply {
            text = "BLOCKED"
            setTextColor(AMBER)
            textSize = 13f
            letterSpacing = 0.18f
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }
        title = TextView(this).apply {
            setTextColor(TEXT)
            textSize = 34f
            typeface = Typeface.create("sans-serif-light", Typeface.NORMAL)
            setPadding(0, dp(14f), 0, dp(10f))
        }
        val line = TextView(this).apply {
            setTextColor(MUTED)
            textSize = 14f
            letterSpacing = 0.08f
            typeface = Typeface.MONOSPACE
        }
        windowLine = line
        val button = TextView(this).apply {
            text = "Back to focus"
            setTextColor(DARK)
            textSize = 15f
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            gravity = Gravity.CENTER
            setPadding(dp(26f), dp(14f), dp(26f), dp(14f))
            minHeight = dp(48f)
            background = GradientDrawable().apply {
                setColor(TEXT)
                cornerRadius = dp(999f).toFloat()
            }
            isClickable = true
            isFocusable = true
            contentDescription = "Back to focus"
            setOnClickListener { goHome() }
        }

        box.addView(kicker)
        box.addView(title)
        box.addView(line)
        val bp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        bp.topMargin = dp(26f)
        box.addView(button, bp)

        val lp = FrameLayout.LayoutParams(dp(520f).coerceAtMost(resources.displayMetrics.widthPixels - dp(48f)), ViewGroup.LayoutParams.WRAP_CONTENT)
        lp.gravity = Gravity.CENTER
        root.addView(box, lp)
        card = box
        return root
    }

    private fun bind(i: Intent?) {
        val label = i?.getStringExtra(EXTRA_LABEL)?.takeIf { it.isNotBlank() } ?: "This app"
        title.text = "$label is blocked"
        val s = FocusStore(this)
        windowLine?.text = FocusStore.fmt(s.startMin) + " – " + FocusStore.fmt(s.endMin)
    }

    private fun animateIn() {
        val c = card ?: return
        c.alpha = 0f
        c.scaleX = 0.88f
        c.scaleY = 0.88f
        c.translationY = dp(12f).toFloat()
        c.animate().alpha(1f).scaleX(1f).scaleY(1f).translationY(0f)
            .setDuration(420).setInterpolator(OvershootInterpolator(1.4f))
            .withEndAction { shake() }
            .start()
    }

    private fun shake() {
        val d = dp(9f).toFloat()
        ObjectAnimator.ofFloat(title, View.TRANSLATION_X, 0f, -d, d, -d * 0.6f, d * 0.4f, 0f).apply {
            duration = 480
            interpolator = DecelerateInterpolator()
            start()
        }
    }

    private fun goHome() {
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            startActivity(home)
        } catch (ignored: Exception) {
        }
        finish()
        @Suppress("DEPRECATION")
        overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
    }

    companion object {
        const val EXTRA_LABEL = "label"
        private val BG = Color.parseColor("#0A0A0B")
        private val CARD = Color.parseColor("#121214")
        private val BORDER = Color.parseColor("#232327")
        private val TEXT = Color.parseColor("#F4F4F2")
        private val MUTED = Color.parseColor("#85857F")
        private val AMBER = Color.parseColor("#85857F")
        private val DARK = Color.parseColor("#0A0A0B")

        fun show(context: Context, label: String) {
            val i = Intent(context, BlockActivity::class.java)
                .putExtra(EXTRA_LABEL, label)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            context.startActivity(i)
        }
    }
}
