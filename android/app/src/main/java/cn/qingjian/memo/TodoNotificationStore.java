package cn.qingjian.memo;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.AlarmManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.util.HashSet;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class TodoNotificationStore {
    private static final String PREFS_NAME = "qingjian_todo_notification";
    private static final String TODOS_KEY = "todos";
    private static final String PENDING_WIDGET_COMPLETIONS_KEY =
        "pending_widget_completions";
    private static final String PERMISSION_REQUESTED_KEY = "permission_requested";
    private static final String CHANNEL_ID = "qingjian_persistent_todos";
    private static final String GROUP_KEY = "cn.qingjian.memo.PERSISTENT_TODOS";
    private static final int SUMMARY_NOTIFICATION_ID = 1600;
    private static final int TODO_NOTIFICATION_ID = 1601;
    private static final int RECURRENCE_ALARM_ID = 1650;

    private TodoNotificationStore() {}

    static void replaceTodos(Context context, JSONArray todos) {
        JSONArray previous = loadTodos(context);
        preferences(context).edit().putString(TODOS_KEY, todos.toString()).apply();
        cancelRemovedNotifications(context, previous, todos);
        scheduleNextRecurrence(context, todos);
        TodoListWidgetProvider.notifyDataChanged(context);
    }

    static void markPermissionRequested(Context context) {
        preferences(context).edit().putBoolean(PERMISSION_REQUESTED_KEY, true).apply();
    }

    static boolean wasPermissionRequested(Context context) {
        return preferences(context).getBoolean(PERMISSION_REQUESTED_KEY, false);
    }

    static boolean canPostNotifications(Context context) {
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            return false;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    static boolean refresh(Context context) {
        JSONArray allTodos = restoreDueRecurringTodos(context, loadTodos(context));
        scheduleNextRecurrence(context, allTodos);
        JSONArray todos = notificationTodos(allTodos);
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        manager.cancel(SUMMARY_NOTIFICATION_ID);
        if (todos.length() == 0) {
            return false;
        }
        if (!canPostNotifications(context)) {
            return false;
        }

        createChannel(context);
        int displayedCount = 0;
        for (int index = 0; index < todos.length(); index++) {
            JSONObject todo = todos.optJSONObject(index);
            if (todo == null) continue;
            String title = todo.optString("title", "").trim();
            if (title.isEmpty()) title = "无主题待办";
            String id = todo.optString("id", title);
            String detail = notificationDetail(todo);
            int color = parseColor(todo.optString("color", ""));
            PendingIntent contentIntent = openTodoIntent(context, id);

            NotificationCompat.Builder notification = new NotificationCompat.Builder(
                context,
                CHANNEL_ID
            )
                .setSmallIcon(R.drawable.ic_stat_note)
                .setLargeIcon(appIconBitmap(context))
                .setColor(color)
                .setContentTitle(title)
                .setContentIntent(contentIntent)
                .setSubText("轻笺待办")
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setOngoing(true)
                .setAutoCancel(false)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setShowWhen(false)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE);
            if (!detail.isEmpty()) {
                notification
                    .setContentText(detail)
                    .setStyle(
                        new NotificationCompat.BigTextStyle()
                            .bigText(detail)
                            .setSummaryText("轻笺待办")
                    );
            }

            if (todos.length() > 1) {
                notification
                    .setGroup(GROUP_KEY)
                    .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY)
                    .setSortKey(String.format(Locale.ROOT, "%06d", index));
            }

            try {
                manager.notify(notificationTag(id), TODO_NOTIFICATION_ID, notification.build());
                displayedCount += 1;
            } catch (SecurityException ignored) {
                return false;
            }
        }
        if (displayedCount > 1) {
            postGroupSummary(context, manager, todos, displayedCount);
        }
        return displayedCount > 0;
    }

    private static SharedPreferences preferences(Context context) {
        return context
            .getApplicationContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    static JSONArray loadTodos(Context context) {
        String raw = preferences(context).getString(TODOS_KEY, "[]");
        try {
            return new JSONArray(raw);
        } catch (JSONException ignored) {
            return new JSONArray();
        }
    }

    static JSONArray pendingTodos(Context context) {
        JSONArray pending = new JSONArray();
        JSONArray todos = restoreDueRecurringTodos(context, loadTodos(context));
        for (int index = 0; index < todos.length(); index++) {
            JSONObject todo = todos.optJSONObject(index);
            if (todo == null || !todo.optString("completedAt", "").isEmpty()) continue;
            pending.put(todo);
        }
        return pending;
    }

    static boolean completeTodoFromWidget(Context context, String todoId) {
        if (todoId == null || todoId.trim().isEmpty()) return false;

        JSONArray todos = loadTodos(context);
        boolean changed = false;
        String completedAt = formatIsoTime(new Date());
        for (int index = 0; index < todos.length(); index++) {
            JSONObject todo = todos.optJSONObject(index);
            if (
                todo == null ||
                !todoId.equals(todo.optString("id", "")) ||
                !todo.optString("completedAt", "").isEmpty()
            ) {
                continue;
            }
            try {
                todo.put("completedAt", completedAt);
                changed = true;
            } catch (JSONException ignored) {
                return false;
            }
            break;
        }
        if (!changed) return false;

        SharedPreferences prefs = preferences(context);
        Set<String> queued = new HashSet<>(
            prefs.getStringSet(
                PENDING_WIDGET_COMPLETIONS_KEY,
                Collections.emptySet()
            )
        );
        queued.add(todoId);
        prefs
            .edit()
            .putString(TODOS_KEY, todos.toString())
            .putStringSet(PENDING_WIDGET_COMPLETIONS_KEY, queued)
            .apply();

        NotificationManagerCompat.from(context).cancel(
            notificationTag(todoId),
            TODO_NOTIFICATION_ID
        );
        scheduleNextRecurrence(context, todos);
        refresh(context);
        TodoListWidgetProvider.notifyDataChanged(context);
        return true;
    }

    static JSONArray consumeWidgetCompletions(Context context) {
        SharedPreferences prefs = preferences(context);
        Set<String> queued = new HashSet<>(
            prefs.getStringSet(
                PENDING_WIDGET_COMPLETIONS_KEY,
                Collections.emptySet()
            )
        );
        ArrayList<String> sorted = new ArrayList<>(queued);
        Collections.sort(sorted);
        JSONArray result = new JSONArray();
        for (String todoId : sorted) result.put(todoId);
        if (!queued.isEmpty()) {
            prefs.edit().remove(PENDING_WIDGET_COMPLETIONS_KEY).apply();
        }
        return result;
    }

    private static JSONArray restoreDueRecurringTodos(
        Context context,
        JSONArray todos
    ) {
        long now = System.currentTimeMillis();
        boolean changed = false;
        for (int index = 0; index < todos.length(); index++) {
            JSONObject todo = todos.optJSONObject(index);
            if (todo == null || todo.optString("completedAt", "").isEmpty()) {
                continue;
            }
            String nextAt = todo.optString("recurrenceNextAt", "").trim();
            long nextTime = parseIsoTime(nextAt);
            if (nextTime <= 0 || nextTime > now) continue;
            try {
                todo.put("completedAt", "");
                todo.put("targetAtLabel", todo.optString("recurrenceNextAtLabel", ""));
                todo.put("recurrenceNextAt", "");
                todo.put("recurrenceNextAtLabel", "");
                changed = true;
            } catch (JSONException ignored) {
                // JSONObject values above are always valid strings.
            }
        }
        if (changed) {
            preferences(context).edit().putString(TODOS_KEY, todos.toString()).apply();
        }
        return todos;
    }

    private static void scheduleNextRecurrence(
        Context context,
        JSONArray todos
    ) {
        long nextTime = Long.MAX_VALUE;
        for (int index = 0; index < todos.length(); index++) {
            JSONObject todo = todos.optJSONObject(index);
            if (todo == null || todo.optString("completedAt", "").isEmpty()) {
                continue;
            }
            long value = parseIsoTime(todo.optString("recurrenceNextAt", ""));
            if (value > 0 && value < nextTime) nextTime = value;
        }

        AlarmManager alarmManager = context.getSystemService(AlarmManager.class);
        if (alarmManager == null) return;
        Intent intent = new Intent(context, RecurrenceReceiver.class);
        PendingIntent alarm = PendingIntent.getBroadcast(
            context,
            RECURRENCE_ALARM_ID,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        alarmManager.cancel(alarm);
        if (nextTime == Long.MAX_VALUE) return;
        alarmManager.setAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            Math.max(System.currentTimeMillis() + 1000, nextTime),
            alarm
        );
    }

    private static long parseIsoTime(String value) {
        if (value == null || value.trim().isEmpty()) return -1;
        try {
            Date parsed = new SimpleDateFormat(
                "yyyy-MM-dd'T'HH:mm:ss.SSSX",
                Locale.US
            ).parse(value);
            return parsed == null ? -1 : parsed.getTime();
        } catch (ParseException ignored) {
            return -1;
        }
    }

    private static String formatIsoTime(Date value) {
        SimpleDateFormat formatter = new SimpleDateFormat(
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            Locale.US
        );
        formatter.setTimeZone(TimeZone.getTimeZone("UTC"));
        return formatter.format(value);
    }

    private static JSONArray notificationTodos(JSONArray todos) {
        JSONArray selected = new JSONArray();
        for (int index = 0; index < todos.length(); index++) {
            JSONObject todo = todos.optJSONObject(index);
            if (
                todo == null ||
                !todo.optBoolean("showInNotification", false) ||
                !todo.optString("completedAt", "").isEmpty()
            ) {
                continue;
            }
            selected.put(todo);
        }
        return selected;
    }

    private static void cancelRemovedNotifications(
        Context context,
        JSONArray previous,
        JSONArray current
    ) {
        Set<String> currentIds = todoIds(notificationTodos(current));
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        for (String oldId : todoIds(notificationTodos(previous))) {
            if (!currentIds.contains(oldId)) {
                manager.cancel(notificationTag(oldId), TODO_NOTIFICATION_ID);
            }
        }
    }

    private static Set<String> todoIds(JSONArray todos) {
        Set<String> ids = new HashSet<>();
        for (int index = 0; index < todos.length(); index++) {
            JSONObject todo = todos.optJSONObject(index);
            if (todo == null) continue;
            String id = todo.optString("id", "").trim();
            if (!id.isEmpty()) ids.add(id);
        }
        return ids;
    }

    private static String notificationTag(String id) {
        return "qingjian-todo:" + id;
    }

    private static PendingIntent openTodoIntent(Context context, String id) {
        Intent openApp = new Intent(
            Intent.ACTION_VIEW,
            Uri.parse("qingjian://open?todo=" + Uri.encode(id)),
            context,
            MainActivity.class
        ).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
            context,
            id.hashCode(),
            openApp,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static String notificationDetail(JSONObject todo) {
        String combined = todo.optString("detail", "").trim();
        if (!combined.isEmpty()) return combined;
        String priority = todo.optString("priorityIndicator", "").trim();
        String deadline = todo.optString("targetAtLabel", "").trim();
        if (!priority.isEmpty() && !deadline.isEmpty()) {
            return priority + " · " + deadline;
        }
        if (!priority.isEmpty()) return priority;
        if (!deadline.isEmpty()) return deadline;
        return "";
    }

    private static void postGroupSummary(
        Context context,
        NotificationManagerCompat manager,
        JSONArray todos,
        int displayedCount
    ) {
        NotificationCompat.InboxStyle style = new NotificationCompat.InboxStyle()
            .setBigContentTitle(displayedCount + " 条常驻待办")
            .setSummaryText("轻笺待办");
        int color = Color.rgb(0, 122, 255);
        for (int index = 0; index < todos.length(); index++) {
            JSONObject todo = todos.optJSONObject(index);
            if (todo == null) continue;
            String title = todo.optString("title", "").trim();
            if (title.isEmpty()) title = "无主题待办";
            String detail = notificationDetail(todo);
            style.addLine(detail.isEmpty() ? title : title + " · " + detail);
            if (index == 0) {
                color = parseColor(todo.optString("color", ""));
            }
        }

        NotificationCompat.Builder summary = new NotificationCompat.Builder(
            context,
            CHANNEL_ID
        )
            .setSmallIcon(R.drawable.ic_stat_note)
            .setLargeIcon(appIconBitmap(context))
            .setColor(color)
            .setContentTitle("轻笺 · " + displayedCount + " 条待办")
            .setContentText("展开查看每条事项")
            .setContentIntent(openAppIntent(context))
            .setStyle(style)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setGroup(GROUP_KEY)
            .setGroupSummary(true)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY);
        try {
            manager.notify(SUMMARY_NOTIFICATION_ID, summary.build());
        } catch (SecurityException ignored) {
            // Permission can be revoked while the app is refreshing notifications.
        }
    }

    private static PendingIntent openAppIntent(Context context) {
        Intent openApp = new Intent(
            Intent.ACTION_VIEW,
            Uri.parse("qingjian://open"),
            context,
            MainActivity.class
        ).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
            context,
            SUMMARY_NOTIFICATION_ID,
            openApp,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static int parseColor(String value) {
        try {
            return Color.parseColor(value);
        } catch (IllegalArgumentException ignored) {
            return Color.rgb(0, 122, 255);
        }
    }

    private static Bitmap appIconBitmap(Context context) {
        Drawable icon = context.getApplicationInfo().loadIcon(
            context.getPackageManager()
        );
        int size = Math.round(
            48 * context.getResources().getDisplayMetrics().density
        );
        Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        icon.setBounds(0, 0, size, size);
        icon.draw(canvas);
        return bitmap;
    }

    private static void createChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "常驻待办事项",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("显示你手动勾选的未完成待办事项");
        channel.setShowBadge(true);
        channel.setSound(null, null);
        manager.createNotificationChannel(channel);
    }
}
