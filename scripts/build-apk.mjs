import { execFileSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const android = join(root, 'apps', 'rider-app', 'android');
function build() {
  const sdk = process.argv[2] || process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
    (process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android', 'Sdk'));
  if (!sdk || !existsSync(join(sdk, 'platforms', 'android-36', 'android.jar'))) {
    throw new Error('未找到 Android SDK Platform 36。用 npm run android:apk -- "SDK路径" "JDK路径" 指定已安装的工具。');
  }
  const jdk = process.argv[3] || process.env.JAVA_HOME;
  const suffix = process.platform === 'win32' ? '.exe' : '';
  if (!jdk || !existsSync(join(jdk, 'bin', 'javac' + suffix))) throw new Error('请指定 JDK 21 路径');
  if (!process.env.npm_execpath) throw new Error('请通过 npm run android:apk 执行');
  const env = {
    ...process.env, JAVA_HOME: resolve(jdk), ANDROID_HOME: resolve(sdk), ANDROID_SDK_ROOT: resolve(sdk),
    GRADLE_USER_HOME: join(root, 'data', 'gradle-cache')
  };
  const options = { env, cwd: root, windowsHide: true, stdio: 'inherit' };
  execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'android:sync'], options);
  execFileSync(join(env.JAVA_HOME, 'bin', 'java' + suffix), [
    '-classpath', join(android, 'gradle', 'wrapper', 'gradle-wrapper.jar'),
    'org.gradle.wrapper.GradleWrapperMain', '--no-daemon', '-Pandroid.overridePathCheck=true',
    '-Pandroid.builder.sdkDownload=false', 'assembleDebug'
  ], { ...options, cwd: android });
  const out = join(root, 'artifacts', 'apk');
  mkdirSync(out, { recursive: true });
  const file = join(out, 'Cheery-Rider-debug-' + Date.now() + '.apk');
  copyFileSync(join(android, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'), file, constants.COPYFILE_EXCL);
  console.log(file, createHash('sha256').update(readFileSync(file)).digest('hex'));
}

try {
  build();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
