package cn.qingjian.memo;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;
import android.widget.Toast;

public class QuickAddWidgetProvider extends AppWidgetProvider {
    static final String ACTION_WIDGET_PINNED =
        "cn.qingjian.memo.action.WIDGET_PINNED";

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (ACTION_WIDGET_PINNED.equals(intent.getAction())) {
            Toast.makeText(
                context,
                "轻笺“＋”小部件已添加到桌面",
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

    private static void updateWidget(
        Context context,
        AppWidgetManager manager,
        int appWidgetId
    ) {
        Intent addTodo = new Intent(
            Intent.ACTION_VIEW,
            Uri.parse("qingjian://add-todo"),
            context,
            MainActivity.class
        ).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            context,
            appWidgetId,
            addTodo,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        RemoteViews views = new RemoteViews(
            context.getPackageName(),
            R.layout.widget_quick_add
        );
        views.setOnClickPendingIntent(R.id.widget_quick_add_root, pendingIntent);
        manager.updateAppWidget(appWidgetId, views);
    }
}
