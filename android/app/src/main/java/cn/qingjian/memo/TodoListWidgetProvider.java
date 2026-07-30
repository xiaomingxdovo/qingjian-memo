package cn.qingjian.memo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.widget.RemoteViews;
import android.widget.Toast;

public class TodoListWidgetProvider extends AppWidgetProvider {
    static final String ACTION_WIDGET_PINNED =
        "cn.qingjian.memo.action.TODO_LIST_WIDGET_PINNED";

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_WIDGET_PINNED.equals(intent.getAction())) {
            Toast.makeText(
                context,
                "轻笺待办小部件已添加到桌面",
                Toast.LENGTH_SHORT
            ).show();
        }
    }

    @Override
    public void onUpdate(
        Context context,
        AppWidgetManager appWidgetManager,
        int[] appWidgetIds
    ) {
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        Bundle newOptions
    ) {
        updateWidget(context, appWidgetManager, appWidgetId);
    }

    static void notifyDataChanged(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        ComponentName provider = new ComponentName(
            context,
            TodoListWidgetProvider.class
        );
        int[] widgetIds = manager.getAppWidgetIds(provider);
        if (widgetIds.length == 0) return;
        manager.notifyAppWidgetViewDataChanged(widgetIds, R.id.widget_todo_list);
        for (int widgetId : widgetIds) {
            updateWidget(context, manager, widgetId);
        }
    }

    private static void updateWidget(
        Context context,
        AppWidgetManager manager,
        int appWidgetId
    ) {
        RemoteViews views = new RemoteViews(
            context.getPackageName(),
            R.layout.widget_todo_list
        );
        Intent serviceIntent = new Intent(
            context,
            TodoListWidgetService.class
        )
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
            .setData(
                Uri.parse(
                    "qingjian://widget/todos?widget=" + appWidgetId
                )
            );
        views.setRemoteAdapter(R.id.widget_todo_list, serviceIntent);
        views.setEmptyView(R.id.widget_todo_list, R.id.widget_todo_empty);

        int count = TodoNotificationStore.pendingTodos(context).length();
        views.setTextViewText(
            R.id.widget_todo_count,
            count == 0 ? "已完成" : count + " 条待办"
        );

        PendingIntent openApp = openAppIntent(context, appWidgetId);
        views.setOnClickPendingIntent(R.id.widget_todo_root, openApp);
        views.setOnClickPendingIntent(R.id.widget_todo_header, openApp);

        Intent templateIntent = new Intent(
            context,
            TodoWidgetActionReceiver.class
        );
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }
        PendingIntent template = PendingIntent.getBroadcast(
            context,
            1900 + appWidgetId,
            templateIntent,
            flags
        );
        views.setPendingIntentTemplate(R.id.widget_todo_list, template);
        manager.updateAppWidget(appWidgetId, views);
    }

    private static PendingIntent openAppIntent(Context context, int requestCode) {
        Intent openApp = new Intent(
            Intent.ACTION_VIEW,
            Uri.parse("qingjian://open"),
            context,
            MainActivity.class
        ).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
            context,
            requestCode,
            openApp,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
