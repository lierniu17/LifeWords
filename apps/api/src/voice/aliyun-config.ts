// Aliyun credentials — parsed once at startup so a missing key fails there, by
// name, instead of as a learner-facing "语音暂时用不了" on every turn.

export interface AliyunConfig {
  accessKeyId: string;
  accessKeySecret: string;
  appKey: string;
}

export function readAliyunConfig(env: Record<string, string | undefined>): AliyunConfig {
  const read = (name: string): string => env[name]?.trim() ?? "";
  const config = {
    accessKeyId: read("ALIYUN_ACCESS_KEY_ID"),
    accessKeySecret: read("ALIYUN_ACCESS_KEY_SECRET"),
    appKey: read("ALIYUN_NLS_APPKEY"),
  };
  const missing = [
    config.accessKeyId ? null : "ALIYUN_ACCESS_KEY_ID",
    config.accessKeySecret ? null : "ALIYUN_ACCESS_KEY_SECRET",
    config.appKey ? null : "ALIYUN_NLS_APPKEY",
  ].filter((name) => name !== null);
  if (missing.length > 0) {
    throw new Error(`VOICE_ADAPTER=real 缺少环境变量：${missing.join(", ")}`);
  }
  return config;
}
