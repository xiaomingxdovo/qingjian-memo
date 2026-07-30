import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { isAndroidApp } from "./platform";

/**
 * Android WebView does not reliably honor an anchor element's download
 * attribute. Write the backup to the private cache and hand it to Android's
 * system share sheet instead. The cache copy may be reclaimed by Android.
 */
export async function shareBackupOnAndroid(
  backup: Blob,
  filename: string
): Promise<boolean> {
  if (!isAndroidApp()) return false;

  const { uri } = await Filesystem.writeFile({
    path: `backups/${filename}`,
    data: await backup.text(),
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    recursive: true
  });
  await Share.share({
    title: "导出轻笺备份",
    text: "轻笺 JSON 备份",
    files: [uri],
    dialogTitle: "保存或分享备份"
  });
  return true;
}
