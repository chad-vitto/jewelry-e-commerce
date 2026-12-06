import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAuthStore } from '@/store';
import { useTheme } from '@/hooks/useTheme';
import type { AppColors } from '@/constants/themes';

type CallbackState = 'processing' | 'success' | 'error';
type CallbackParameters = { code?: string; tokenHash?: string; type?: string; accessToken?: string; refreshToken?: string; error?: string; errorCode?: string; errorDescription?: string };

function getFirstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function getRedirectErrorMessage(errorCode?: string, errorDescription?: string) {
  const value = `${errorCode ?? ''} ${errorDescription ?? ''}`.toLowerCase();
  if (value.includes('expired')) return 'This confirmation link has expired. Please request a new confirmation email.';
  if (value.includes('invalid') || value.includes('access_denied')) return 'This confirmation link is invalid or has already been used. Please request a new confirmation email.';
  return 'We could not confirm your email. Please request a new confirmation email and try again.';
}

function getCallbackParameters(url: string): CallbackParameters {
  const parsed = Linking.parse(url);
  const fragmentParams = new URLSearchParams(url.includes('#') ? url.slice(url.indexOf('#') + 1) : '');
  const value = (key: string) => {
    const queryValue = parsed.queryParams?.[key];
    return typeof queryValue === 'string' ? queryValue : fragmentParams.get(key) ?? undefined;
  };
  return {
    code: value('code'),
    tokenHash: value('token_hash'),
    type: value('type'),
    accessToken: value('access_token'),
    refreshToken: value('refresh_token'),
    error: value('error'),
    errorCode: value('error_code'),
    errorDescription: value('error_description'),
  };
}

export default function AuthCallbackScreen() {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const router = useRouter();
  const routeParams = useLocalSearchParams<{
    code?: string | string[];
    token_hash?: string | string[];
    type?: string | string[];
    access_token?: string | string[];
    refresh_token?: string | string[];
    error?: string | string[];
    error_code?: string | string[];
    error_description?: string | string[];
  }>();
  const completeEmailConfirmation = useAuthStore((state) => state.completeEmailConfirmation);
  const attemptedCallback = useRef<string | null>(null);
  const [linkedParams, setLinkedParams] = useState<CallbackParameters | null>(null);
  const [state, setState] = useState<CallbackState>('processing');
  const [message, setMessage] = useState('Confirming your email…');
  const routerParams = useMemo<CallbackParameters>(() => ({
    code: getFirstParam(routeParams.code), tokenHash: getFirstParam(routeParams.token_hash), type: getFirstParam(routeParams.type),
    accessToken: getFirstParam(routeParams.access_token), refreshToken: getFirstParam(routeParams.refresh_token),
    error: getFirstParam(routeParams.error), errorCode: getFirstParam(routeParams.error_code), errorDescription: getFirstParam(routeParams.error_description),
  }), [routeParams]);
  // Android can report a path-only cold-start URL while Expo Router still has
  // the query params from the intent. Merge both sources so an incomplete URL
  // never discards a valid code, token hash, or fragment session.
  const params = useMemo<CallbackParameters>(() => ({
    code: linkedParams?.code ?? routerParams.code,
    tokenHash: linkedParams?.tokenHash ?? routerParams.tokenHash,
    type: linkedParams?.type ?? routerParams.type,
    accessToken: linkedParams?.accessToken ?? routerParams.accessToken,
    refreshToken: linkedParams?.refreshToken ?? routerParams.refreshToken,
    error: linkedParams?.error ?? routerParams.error,
    errorCode: linkedParams?.errorCode ?? routerParams.errorCode,
    errorDescription: linkedParams?.errorDescription ?? routerParams.errorDescription,
  }), [linkedParams, routerParams]);

  const [initialUrlLoaded, setInitialUrlLoaded] = useState(false);

  useEffect(() => {
    let active = true;

    const inspectUrl = (url: string | null) => {
      if (!url) return;

      setLinkedParams(getCallbackParameters(url));
    };

    void Linking.getInitialURL().then((url) => {
      if (!active) return;

      inspectUrl(url);
      setInitialUrlLoaded(true);
    }).catch((error) => {
      console.error('[INITIAL URL ERROR]', error);
      if (active) setInitialUrlLoaded(true);
    });

    const subscription = Linking.addEventListener('url', ({ url }) => {
      inspectUrl(url);
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!initialUrlLoaded || state !== 'processing') return;

    const hasConfirmationCredentials = Boolean(
      params.code ||
      (params.tokenHash && (params.type === 'signup' || params.type === 'email')) ||
      (params.accessToken && params.refreshToken)
    );

    const hasRedirectError = Boolean(params.error || params.errorCode);

    if (!hasConfirmationCredentials && !hasRedirectError) {
      return;
    }
    const attemptKey = params.code ?? params.tokenHash ?? params.accessToken ?? `redirect:${params.errorCode ?? 'missing'}`;
    if (attemptedCallback.current === attemptKey) return;
    attemptedCallback.current = attemptKey;

    void (async () => {
      const result = await completeEmailConfirmation(params);
      if (result.error) {
        setMessage(params.error && !hasConfirmationCredentials
          ? getRedirectErrorMessage(params.errorCode, params.errorDescription)
          : result.error);
        setState('error');
        return;
      }
      setMessage('Your email is confirmed. Signing you in…');
      setState('success');
      setTimeout(() => router.replace('/'), 700);
    })();
  }, [completeEmailConfirmation, initialUrlLoaded, params, router, state]);

  useEffect(() => {
    if (!initialUrlLoaded || state !== 'processing') return;

    const hasConfirmationCredentials = Boolean(
      params.code ||
      (params.tokenHash &&
        (params.type === 'signup' || params.type === 'email')) ||
      (params.accessToken && params.refreshToken)
    );

    const hasRedirectError = Boolean(
      params.error || params.errorCode
    );

    if (hasConfirmationCredentials || hasRedirectError) return;

    const timeout = setTimeout(() => {
      setMessage(
        'We could not retrieve the confirmation details. Please open the confirmation link again.'
      );
      setState('error');
    }, 10000);

    return () => clearTimeout(timeout);
  }, [initialUrlLoaded, state, params]);

  return <View style={styles.container}>
    <Stack.Screen options={{ headerShown: false }} />
    {state === 'processing' && <ActivityIndicator color={colors.gold.DEFAULT} size="large" />}
    <Text style={styles.title}>{state === 'error' ? 'Email confirmation failed' : state === 'success' ? 'Email confirmed' : 'Confirming your email'}</Text>
    <Text style={styles.message}>{message}</Text>
    {state === 'error' && <Pressable style={styles.button} onPress={() => router.replace('/auth/sign-in')}><Text style={styles.buttonText}>Go to sign in</Text></Pressable>}
  </View>;
}

const createStyles = (colors: AppColors) => StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    backgroundColor: colors.primary
  },
  title: {
    marginTop: 20,
    fontFamily: 'CormorantGaramond_700Bold',
    fontSize: 32,
    color: colors.text.primary,
    textAlign: 'center'
  },
  message: {
    marginTop: 12,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 24,
    color: colors.text.secondary,
    textAlign: 'center'
  },
  button: {
    marginTop: 28,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: colors.gold.DEFAULT
  },
  buttonText: {
    fontFamily: 'Inter_600SemiBold',
    color: colors.primary,
    fontSize: 16
  },
});