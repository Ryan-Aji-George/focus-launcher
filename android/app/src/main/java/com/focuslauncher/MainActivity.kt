package com.focuslauncher

import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

    override fun getMainComponentName(): String = "FocusLauncher"

    override fun createReactActivityDelegate(): ReactActivityDelegate =
        DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

    override fun onCreate(savedInstanceState: Bundle?) {
        // A launcher must not restore stale screens after being killed.
        super.onCreate(null)
        // Smooth cross-fade when the tablet turns; the app adds its own settle-in motion.
        val lp = window.attributes
        lp.rotationAnimation = WindowManager.LayoutParams.ROTATION_ANIMATION_CROSSFADE
        window.attributes = lp
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Pressing Home while already in the launcher returns to the home screen.
        if (intent.hasCategory(Intent.CATEGORY_HOME)) FocusModule.emitHome()
    }

    // The launcher is the bottom of the stack: Back must never close it.
    override fun invokeDefaultOnBackPressed() {}
}
