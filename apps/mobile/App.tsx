import type {
  BridgeEvent,
  BridgeRequest,
  BridgeResultMap,
  ShellToWebMessage,
} from '@academy/bridge';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { handleBridgeRequest } from './src/bridge/handlers';
import { QrScannerModal } from './src/components/QrScannerModal';
import { WEB_URL } from './src/config';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export default function App() {
  const webViewRef = useRef<ComponentRef<typeof WebView>>(null);
  const [qrVisible, setQrVisible] = useState(false);
  const qrResolver = useRef<((r: BridgeResultMap['qr.scan']) => void) | null>(null);

  const postToWeb = useCallback((msg: ShellToWebMessage) => {
    const payload = JSON.stringify(JSON.stringify(msg));
    webViewRef.current?.injectJavaScript(
      `window.dispatchEvent(new MessageEvent('message', { data: ${payload} })); true;`,
    );
  }, []);

  const scanQr = useCallback(
    () =>
      new Promise<BridgeResultMap['qr.scan']>((resolve) => {
        qrResolver.current = resolve;
        setQrVisible(true);
      }),
    [],
  );

  const finishQr = (result: BridgeResultMap['qr.scan']) => {
    setQrVisible(false);
    qrResolver.current?.(result);
    qrResolver.current = null;
  };

  const onMessage = useCallback(
    async (e: WebViewMessageEvent) => {
      let req: BridgeRequest;
      try {
        req = JSON.parse(e.nativeEvent.data);
      } catch {
        return;
      }
      try {
        const result = await handleBridgeRequest(req, scanQr);
        postToWeb({ id: req.id, type: req.type, ok: true, result } as ShellToWebMessage);
      } catch (err) {
        postToWeb({
          id: req.id,
          type: req.type,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [postToWeb, scanQr],
  );

  // 푸시 알림을 탭하면 웹에 알려 해당 화면으로 이동하게 한다.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const event: BridgeEvent = {
        event: 'push.opened',
        data: response.notification.request.content.data ?? {},
      };
      postToWeb(event);
    });
    return () => sub.remove();
  }, [postToWeb]);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container}>
        <StatusBar style="dark" />
        <WebView
          ref={webViewRef}
          source={{ uri: WEB_URL }}
          onMessage={onMessage}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={(req) => {
            // 결제(카드사·은행 앱) 등 http(s)가 아닌 스킴은 외부 앱으로 연다.
            // TODO(결제 연동 시): Android intent:// URL 파싱·미설치 앱의 스토어 이동 처리
            if (/^(https?|about|data|blob):/i.test(req.url)) return true;
            void Linking.openURL(req.url).catch(() => undefined);
            return false;
          }}
          setSupportMultipleWindows={false}
          allowsBackForwardNavigationGestures
        />
        <QrScannerModal
          visible={qrVisible}
          onResult={(data) => finishQr({ data })}
          onCancel={() => finishQr({ canceled: true })}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
});
