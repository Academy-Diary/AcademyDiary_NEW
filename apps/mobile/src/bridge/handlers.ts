import type { BridgeRequest, BridgeResultMap } from '@academy/bridge';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Linking } from 'react-native';

/** QR 스캔은 화면(모달)이 필요하므로 App에서 주입한다. */
export type QrScanner = () => Promise<BridgeResultMap['qr.scan']>;

export async function handleBridgeRequest(
  req: BridgeRequest,
  scanQr: QrScanner,
): Promise<BridgeResultMap[BridgeRequest['type']]> {
  switch (req.type) {
    case 'push.getToken':
      return { token: await getPushToken() };
    case 'qr.scan':
      return scanQr();
    case 'location.getCurrent': {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') throw new Error('위치 권한이 거부되었습니다.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      return {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      };
    }
    case 'secureStore.get':
      return { value: await SecureStore.getItemAsync(req.key) };
    case 'secureStore.set':
      await SecureStore.setItemAsync(req.key, req.value);
      return null;
    case 'secureStore.delete':
      await SecureStore.deleteItemAsync(req.key);
      return null;
    case 'external.open':
      await Linking.openURL(req.url);
      return null;
  }
}

async function getPushToken(): Promise<string | null> {
  if (!Device.isDevice) return null; // 시뮬레이터/에뮬레이터는 푸시 토큰 발급 불가
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') {
    ({ status } = await Notifications.requestPermissionsAsync());
  }
  if (status !== 'granted') return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  const { data } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  return data;
}
