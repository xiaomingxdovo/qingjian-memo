package cn.qingjian.memo;

import android.app.PendingIntent;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import android.widget.Toast;

@CapacitorPlugin(name = "DeviceActions")
public class DeviceActionsPlugin extends Plugin {
    @PluginMethod
    public void pinQuickAddWidget(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            JSObject result = new JSObject();
            result.put("supported", false);
            result.put("requested", false);
            result.put("alreadyAdded", false);
            call.resolve(result);
            return;
        }

        Activity activity = getActivity();
        if (activity == null) {
            JSObject result = new JSObject();
            result.put("supported", false);
            result.put("requested", false);
            result.put("alreadyAdded", false);
            call.resolve(result);
            return;
        }

        activity.runOnUiThread(() -> {
            AppWidgetManager manager = AppWidgetManager.getInstance(activity);
            ComponentName provider = new ComponentName(
                activity,
                QuickAddWidgetProvider.class
            );
            boolean alreadyAdded = manager.getAppWidgetIds(provider).length > 0;
            boolean supported = manager.isRequestPinAppWidgetSupported();
            boolean requested = false;
            if (!alreadyAdded && supported) {
                Intent callbackIntent = new Intent(
                    activity,
                    QuickAddWidgetProvider.class
                ).setAction(QuickAddWidgetProvider.ACTION_WIDGET_PINNED);
                PendingIntent callback = PendingIntent.getBroadcast(
                    activity,
                    1700,
                    callbackIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                try {
                    requested = manager.requestPinAppWidget(provider, null, callback);
                } catch (RuntimeException ignored) {
                    requested = false;
                }
            }

            String feedback;
            if (alreadyAdded) {
                feedback = "桌面上已经有轻笺快捷添加小部件";
            } else if (requested) {
                feedback = "已向桌面发送请求，请确认添加";
            } else {
                feedback = "请长按桌面空白处，从“小部件”中选择轻笺";
            }
            Toast.makeText(activity, feedback, Toast.LENGTH_LONG).show();

            JSObject result = new JSObject();
            result.put("supported", supported);
            result.put("requested", requested);
            result.put("alreadyAdded", alreadyAdded);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void pinTodoListWidget(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            JSObject result = new JSObject();
            result.put("supported", false);
            result.put("requested", false);
            result.put("alreadyAdded", false);
            call.resolve(result);
            return;
        }

        Activity activity = getActivity();
        if (activity == null) {
            JSObject result = new JSObject();
            result.put("supported", false);
            result.put("requested", false);
            result.put("alreadyAdded", false);
            call.resolve(result);
            return;
        }

        activity.runOnUiThread(() -> {
            AppWidgetManager manager = AppWidgetManager.getInstance(activity);
            ComponentName provider = new ComponentName(
                activity,
                TodoListWidgetProvider.class
            );
            boolean alreadyAdded = manager.getAppWidgetIds(provider).length > 0;
            boolean supported = manager.isRequestPinAppWidgetSupported();
            boolean requested = false;
            if (!alreadyAdded && supported) {
                Intent callbackIntent = new Intent(
                    activity,
                    TodoListWidgetProvider.class
                ).setAction(TodoListWidgetProvider.ACTION_WIDGET_PINNED);
                PendingIntent callback = PendingIntent.getBroadcast(
                    activity,
                    1800,
                    callbackIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                try {
                    requested = manager.requestPinAppWidget(provider, null, callback);
                } catch (RuntimeException ignored) {
                    requested = false;
                }
            }

            String feedback;
            if (alreadyAdded) {
                feedback = "桌面上已经有轻笺待办列表小部件";
            } else if (requested) {
                feedback = "已向桌面发送待办小部件请求，请确认添加";
            } else {
                feedback = "请长按桌面空白处，从“小部件”中选择轻笺待办";
            }
            Toast.makeText(activity, feedback, Toast.LENGTH_LONG).show();

            JSObject result = new JSObject();
            result.put("supported", supported);
            result.put("requested", requested);
            result.put("alreadyAdded", alreadyAdded);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Intent intent;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        } else {
            intent = appDetailsIntent();
        }
        resolveStarted(call, startSafely(intent) || startSafely(appDetailsIntent()), "通知设置");
    }

    @PluginMethod
    public void openBatterySettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        resolveStarted(call, startSafely(intent) || startSafely(appDetailsIntent()), "电池设置");
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        resolveStarted(call, startSafely(appDetailsIntent()), "应用详情");
    }

    @PluginMethod
    public void openAutoStartSettings(PluginCall call) {
        boolean openedVendorPage = false;
        for (Intent intent : autoStartCandidates()) {
            if (startSafely(intent)) {
                openedVendorPage = true;
                break;
            }
        }
        boolean started = openedVendorPage || startSafely(appDetailsIntent());
        JSObject result = new JSObject();
        result.put("opened", started);
        result.put("destination", openedVendorPage ? "vendor" : "app-details");
        call.resolve(result);
    }

    private void resolveStarted(PluginCall call, boolean opened, String destination) {
        JSObject result = new JSObject();
        result.put("opened", opened);
        result.put("destination", destination);
        call.resolve(result);
    }

    private Intent appDetailsIntent() {
        return new Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:" + getContext().getPackageName())
        );
    }

    private boolean startSafely(Intent intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            return true;
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private List<Intent> autoStartCandidates() {
        String manufacturer = Build.MANUFACTURER.toLowerCase(Locale.ROOT);
        List<ComponentName> components = new ArrayList<>();
        if (manufacturer.contains("xiaomi") || manufacturer.contains("redmi")) {
            components.add(new ComponentName(
                "com.miui.securitycenter",
                "com.miui.permcenter.autostart.AutoStartManagementActivity"
            ));
        }
        if (manufacturer.contains("huawei") || manufacturer.contains("honor")) {
            components.add(new ComponentName(
                "com.huawei.systemmanager",
                "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"
            ));
        }
        if (manufacturer.contains("oppo") || manufacturer.contains("realme")) {
            components.add(new ComponentName(
                "com.coloros.safecenter",
                "com.coloros.safecenter.permission.startup.StartupAppListActivity"
            ));
            components.add(new ComponentName(
                "com.oplus.battery",
                "com.oplus.powermanager.fuelgaue.PowerConsumptionActivity"
            ));
        }
        if (manufacturer.contains("vivo") || manufacturer.contains("iqoo")) {
            components.add(new ComponentName(
                "com.vivo.permissionmanager",
                "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"
            ));
        }
        if (manufacturer.contains("oneplus")) {
            components.add(new ComponentName(
                "com.oneplus.security",
                "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"
            ));
        }
        List<Intent> intents = new ArrayList<>();
        for (ComponentName component : components) {
            intents.add(new Intent().setComponent(component));
        }
        return intents;
    }
}
