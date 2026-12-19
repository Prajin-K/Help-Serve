import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { PushNotifications } from '@capacitor/push-notifications';
import { HelpServeAPI, getAuthToken } from '../api/client';

export async function initNativeShell() {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await StatusBar.setStyle({ style: Style.Light });
    await StatusBar.setBackgroundColor({ color: '#FAF5EE' });
  } catch {
    // StatusBar optional on older WebViews
  }

  try {
    await SplashScreen.hide();
  } catch {
    // SplashScreen optional
  }

  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back();
    } else {
      CapApp.exitApp();
    }
  });

  try {
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive === 'granted') {
      await PushNotifications.register();
      PushNotifications.addListener('registration', (token) => {
        if (token?.value && getAuthToken()) {
          HelpServeAPI.saveFcmToken(token.value).catch(() => {});
        }
      });
    }
  } catch {
    // Push registration requires google-services.json configured for release
  }
}
