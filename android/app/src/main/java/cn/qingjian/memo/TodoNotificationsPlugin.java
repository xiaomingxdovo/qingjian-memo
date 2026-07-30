package cn.qingjian.memo;

import android.Manifest;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONArray;
import org.json.JSONException;

@CapacitorPlugin(
    name = "TodoNotifications",
    permissions = {
        @Permission(
            alias = TodoNotificationsPlugin.NOTIFICATION_PERMISSION,
            strings = { Manifest.permission.POST_NOTIFICATIONS }
        )
    }
)
public class TodoNotificationsPlugin extends Plugin {
    static final String NOTIFICATION_PERMISSION = "notifications";

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        resolvePermissionStatus(call);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            resolvePermissionStatus(call);
            return;
        }
        TodoNotificationStore.markPermissionRequested(getContext());
        requestPermissionForAlias(
            NOTIFICATION_PERMISSION,
            call,
            "notificationPermissionCallback"
        );
    }

    @PermissionCallback
    public void notificationPermissionCallback(PluginCall call) {
        if (getPermissionState(NOTIFICATION_PERMISSION) == PermissionState.GRANTED) {
            TodoNotificationStore.refresh(getContext());
        }
        resolvePermissionStatus(call);
    }

    @PluginMethod
    public void updateTodos(PluginCall call) {
        JSArray todos = call.getArray("todos");
        if (todos == null) {
            call.reject("todos must be an array");
            return;
        }
        try {
            JSONArray normalized = new JSONArray(todos.toString());
            TodoNotificationStore.replaceTodos(getContext(), normalized);
            boolean displayed = TodoNotificationStore.refresh(getContext());
            JSObject result = new JSObject();
            result.put("displayed", displayed);
            result.put("count", normalized.length());
            call.resolve(result);
        } catch (JSONException error) {
            call.reject("Unable to read todo notification data", error);
        }
    }

    @PluginMethod
    public void consumeWidgetCompletions(PluginCall call) {
        JSObject result = new JSObject();
        result.put(
            "todoIds",
            TodoNotificationStore.consumeWidgetCompletions(getContext())
        );
        call.resolve(result);
    }

    private void resolvePermissionStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("state", notificationPermissionState());
        call.resolve(result);
    }

    private String notificationPermissionState() {
        if (TodoNotificationStore.canPostNotifications(getContext())) {
            return "granted";
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return "denied";
        }
        PermissionState state = getPermissionState(NOTIFICATION_PERMISSION);
        if (
            state == PermissionState.PROMPT &&
            !TodoNotificationStore.wasPermissionRequested(getContext())
        ) {
            return "prompt";
        }
        return "denied";
    }
}
