package cn.qingjian.memo;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import org.json.JSONArray;
import org.json.JSONObject;

public class TodoListWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new TodoListFactory(getApplicationContext());
    }

    private static final class TodoListFactory implements RemoteViewsFactory {
        private final Context context;
        private JSONArray todos = new JSONArray();

        TodoListFactory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {
            onDataSetChanged();
        }

        @Override
        public void onDataSetChanged() {
            todos = TodoNotificationStore.pendingTodos(context);
        }

        @Override
        public void onDestroy() {
            todos = new JSONArray();
        }

        @Override
        public int getCount() {
            return todos.length();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= todos.length()) return null;
            JSONObject todo = todos.optJSONObject(position);
            if (todo == null) return null;

            String id = todo.optString("id", "");
            String title = todo.optString("title", "").trim();
            String content = todo.optString("content", "").trim();
            String priority = todo.optString("priorityLabel", "").trim();
            String targetAt = todo.optString("targetAtLabel", "").trim();
            if (title.isEmpty()) title = "无主题待办";

            RemoteViews row = new RemoteViews(
                context.getPackageName(),
                R.layout.widget_todo_item
            );
            row.setTextViewText(R.id.widget_todo_title, title);
            row.setTextViewText(R.id.widget_todo_content, content);
            row.setViewVisibility(
                R.id.widget_todo_content,
                content.isEmpty() ? View.GONE : View.VISIBLE
            );
            row.setTextViewText(R.id.widget_todo_priority, priority);
            row.setViewVisibility(
                R.id.widget_todo_priority,
                priority.isEmpty() ? View.GONE : View.VISIBLE
            );
            row.setTextViewText(R.id.widget_todo_time, targetAt);
            row.setViewVisibility(
                R.id.widget_todo_time,
                targetAt.isEmpty() ? View.GONE : View.VISIBLE
            );
            row.setInt(
                R.id.widget_todo_accent,
                "setBackgroundColor",
                parseColor(todo.optString("color", ""))
            );
            row.setContentDescription(
                R.id.widget_todo_complete,
                "完成待办：" + title
            );

            Intent open = new Intent()
                .setAction(TodoWidgetActionReceiver.ACTION_OPEN_TODO)
                .setData(
                    Uri.parse(
                        "qingjian://widget/open?todo=" + Uri.encode(id)
                    )
                );
            row.setOnClickFillInIntent(R.id.widget_todo_item_root, open);
            Intent complete = new Intent()
                .setAction(TodoWidgetActionReceiver.ACTION_COMPLETE_TODO)
                .setData(
                    Uri.parse(
                        "qingjian://widget/complete?todo=" + Uri.encode(id)
                    )
                );
            row.setOnClickFillInIntent(R.id.widget_todo_complete, complete);
            return row;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            JSONObject todo = todos.optJSONObject(position);
            return todo == null ? position : todo.optString("id", "").hashCode();
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }

        private int parseColor(String value) {
            try {
                return Color.parseColor(value);
            } catch (IllegalArgumentException ignored) {
                return Color.rgb(0, 122, 255);
            }
        }
    }
}
