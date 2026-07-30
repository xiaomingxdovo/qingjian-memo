package cn.qingjian.memo;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class RecurrenceReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        TodoNotificationStore.refresh(context);
        TodoListWidgetProvider.notifyDataChanged(context);
    }
}
