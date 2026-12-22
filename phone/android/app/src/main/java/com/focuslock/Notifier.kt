package com.focuslock

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/** The "Emergency unlock · 12:34 left" notification with an End now button. */
object Notifier {
    private const val CHANNEL = "emergency"
    private const val ID = 7

    @SuppressLint("MissingPermission") // checked: a SecurityException is caught below
    fun showEmergency(ctx: Context, until: Long) {
        try {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
                nm.createNotificationChannel(
                    NotificationChannel(CHANNEL, "Emergency unlock", NotificationManager.IMPORTANCE_LOW).apply {
                        setShowBadge(false)
                    },
                )
            }
            val end = PendingIntent.getBroadcast(
                ctx,
                1,
                Intent(ctx, EndEmergencyReceiver::class.java),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            val n = NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_lock_small)
                .setContentTitle("Emergency unlock")
                .setContentText("Focus comes back when the timer ends")
                .setWhen(until)
                .setShowWhen(true)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .addAction(0, "End now", end)
                .build()
            NotificationManagerCompat.from(ctx).notify(ID, n)
        } catch (e: SecurityException) {
            // Notifications not allowed: the unlock still works, just without the timer.
        } catch (e: Exception) {
        }
    }

    fun cancel(ctx: Context) {
        try {
            NotificationManagerCompat.from(ctx).cancel(ID)
        } catch (e: Exception) {
        }
    }
}

/** "End now" on the emergency notification. */
class EndEmergencyReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        LockStore(context).endEmergency()
        Notifier.cancel(context)
        LockService.current()?.endEmergencyNow()
    }
}
