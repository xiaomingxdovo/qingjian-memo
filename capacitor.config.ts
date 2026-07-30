import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "cn.qingjian.memo",
  appName: "轻笺",
  webDir: "dist",
  backgroundColor: "#F5F5F7",
  android: {
    allowMixedContent: false,
    backgroundColor: "#F5F5F7",
    minWebViewVersion: 60
  }
};

export default config;
