package cn.qingjian.memo;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

public class TodoWidgetActionReceiver extends BroadcastReceiver {
    static final String ACTION_OPEN_TODO =
        "cn.qingjian.memo.action.WIDGET_OPEN_TODO";
    static final String ACTION_COMPLETE_TODO =
        "cn.qingjian.memo.action.WIDGET_COMPLETE_TODO";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        String todoId = data == null ? null : data.getQueryParameter("todo");

        if (ACTION_COMPLETE_TODO.equals(intent.getAction())) {
            TodoNotificationStore.completeTodoFromWidget(context, todoId);
            return;
        }

        if (ACTION_OPEN_TODO.equals(intent.getAction())) {
            Uri openUri = Uri.parse(
                todoId == null || todoId.isEmpty()
                    ? "qingjian://open"
                    : "qingjian://open?todo=" + Uri.encode(todoId)
            );
            Intent openApp = new Intent(
                Intent.ACTION_VIEW,
                openUri,
                context,
                MainActivity.class
            ).setFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK |
                Intent.FLAG_ACTIVITY_CLEAR_TOP |
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            );
            context.startActivity(openApp);
        }
    }
}
