package cn.qingjian.memo;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TodoNotificationsPlugin.class);
        registerPlugin(DeviceActionsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
