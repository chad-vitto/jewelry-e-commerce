import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, } from 'react-native';
import { ChevronLeft, Database, Package, ShieldAlert } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';
import { useAuthStore } from '@/store';
import type { AppColors } from '@/constants/themes';
import {
  executeResetTestData,
  previewResetTestData,
  type ResetPreview,
  type ResetResult,
} from '@/services/resetTestDataService';

const CONFIRMATION_PHRASE = 'RESET TEST DATA';

export default function ResetTestDataScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const isAdmin = useAuthStore((state) => state.isAdmin);

  const [preview, setPreview] = useState<ResetPreview | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [isLoadingPreview, setIsLoadingPreview] = useState(true);
  const [isExecuting, setIsExecuting] = useState(false);
  const [result, setResult] = useState<ResetResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blockedPreview, setBlockedPreview] = useState<ResetPreview | null>(null);

  const loadPreview = useCallback(async () => {
    setIsLoadingPreview(true);
    setError(null);
    setBlockedPreview(null);
    setResult(null);
    try {
      const nextPreview = await previewResetTestData();
      setPreview(nextPreview);
      if (!nextPreview.safe_to_reset) setBlockedPreview(nextPreview);
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : 'Unable to preview reset test data.');
    } finally {
      setIsLoadingPreview(false);
    }
  }, []);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  const canExecute =
    !isExecuting &&
    !isLoadingPreview &&
    preview?.safe_to_reset === true &&
    confirmation === CONFIRMATION_PHRASE;

  const executeReset = useCallback(async () => {
    if (!canExecute) return;
    setIsExecuting(true);
    setError(null);
    setResult(null);
    try {
      const response = await executeResetTestData(
        CONFIRMATION_PHRASE,
      );
      if (!response.success) {
        setBlockedPreview(response.preview ?? preview);
        setError(response.error ?? 'The reset could not be completed.');
        return;
      }
      if (response.result) setResult(response.result);
    } catch (executeError) {
      console.error('Reset execution failed:', executeError);

      const context = (executeError as { context?: Response })?.context;

      if (context) {
        const responseBody = await context.clone().text();

        console.log('RESET HTTP STATUS:', context.status);
        console.log('RESET EDGE FUNCTION RESPONSE:', responseBody);

        setError(`HTTP ${context.status}: ${responseBody}`);
      } else {
        setError(
          executeError instanceof Error
            ? executeError.message
            : 'The reset could not be completed.'
        );
      }
    } finally {
      setIsExecuting(false);
    }
  }, [canExecute, preview]);

  const summaryRows = preview ? [
    ['Orders', preview.orders],
    ['Order items', preview.order_items],
    ['Payment proofs', preview.payment_proofs],
    ['Inventory reservations', preview.inventory_reservations],
    ['Cart items', preview.cart_items],
    ['Wishlist entries', preview.wishlist_entries],
    ['Inquiries', preview.inquiries],
    ['Order notifications', preview.order_notifications],
    ['Receipt files', preview.receipt_files],
  ] : [];

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.header}>
          <Pressable
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <ChevronLeft size={20} color={colors.gold.DEFAULT} />
          </Pressable>
          <Text style={styles.title}>Reset Test Data</Text>
        </View>

        <Text style={styles.description}>
          Clear testing data and prepare your environment for fresh testing.
        </Text>

        <View style={styles.scopeCard}>
          <Database size={21} color={colors.gold.DEFAULT} />
          <View style={styles.scopeText}>
            <Text style={styles.scopeLabel}>Reset Scope</Text>
            <Text style={styles.scopeValue}>
              {isAdmin ? 'Global Development Reset' : 'Personal Data Reset'}
            </Text>
          </View>
        </View>

        {isLoadingPreview ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator size="small" color={colors.gold.DEFAULT} />
            <Text style={styles.loadingText}>Generating preview…</Text>
          </View>
        ) : null}

        {preview ? (
          <View style={styles.summaryCard}>
            <Text style={styles.sectionTitle}>Preview Summary</Text>
            <View style={styles.grid}>
              {summaryRows.map(([label, value]) => (
                <View key={String(label)} style={styles.stat}>
                  <Text style={styles.statValue}>{String(value)}</Text>
                  <Text style={styles.statLabel}>{String(label)}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {preview ? (
          <View style={styles.preserveCard}>
            <Text style={styles.sectionTitle}>Preserved</Text>
            <Text style={styles.preserveText}>
              Profiles, avatars, shipping addresses, notification preferences, device tokens,
              products, product images, categories, promotions, and unrelated catalog notifications.
            </Text>
          </View>
        ) : null}

        {blockedPreview?.inventory_blockers?.length ? (
          <View style={styles.blockedCard}>
            <ShieldAlert size={22} color={colors.status.error} />
            <View style={styles.blockedText}>
              <Text style={styles.blockedTitle}>Inventory reset blocked</Text>
              <Text style={styles.blockedBody}>
                {blockedPreview.unsafe_reserved_delivered_count} delivered reservation(s) remain
                marked reserved. The reset has stopped until inventory can be reconciled safely.
              </Text>
            </View>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {result ? (
          <View style={styles.resultCard}>
            <Text style={styles.resultTitle}>Reset completed</Text>
            <Text style={styles.resultText}>Deleted orders: {result.deleted_orders}</Text>
            <Text style={styles.resultText}>Deleted order items: {result.deleted_order_items}</Text>
            <Text style={styles.resultText}>Deleted payment proofs: {result.deleted_payment_proofs}</Text>
            <Text style={styles.resultText}>Released/restored reservations: {result.restored_reservations}</Text>
            <Text style={styles.resultText}>Deleted notifications: {result.deleted_order_notifications}</Text>
            <Text style={styles.resultText}>Deleted Storage files: {result.deleted_storage_files ?? 0}</Text>
            {result.failed_storage_files?.length ? (
              <Text style={styles.warningText}>
                {result.failed_storage_files.length} receipt file(s) require retry.
              </Text>
            ) : null}
            {result.storage_cleanup_complete === false ? (
              <Text style={styles.warningText}>Database reset completed with partial Storage cleanup.</Text>
            ) : null}
          </View>
        ) : null}

        {!result ? (
          <View style={styles.confirmCard}>
            <Package size={20} color={colors.gold.DEFAULT} />
            <Text style={styles.confirmLabel}>Type exactly:</Text>
            <Text style={styles.confirmPhrase}>{CONFIRMATION_PHRASE}</Text>
            <TextInput
              value={confirmation}
              onChangeText={setConfirmation}
              placeholder={CONFIRMATION_PHRASE}
              placeholderTextColor={colors.text.muted}
              autoCapitalize="characters"
              autoCorrect={false}
              style={styles.input}
              editable={!isExecuting}
            />
            <Text style={styles.warningText}>
              This operation cannot be undone.
            </Text>
            <Pressable
              style={[styles.resetButton, !canExecute && styles.disabled]}
              onPress={() => void executeReset()}
              disabled={!canExecute}
              accessibilityRole="button"
              accessibilityLabel="Execute reset test data"
            >
              {isExecuting ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text style={styles.resetButtonText}>Reset Test Data</Text>
              )}
            </Pressable>
          </View>
        ) : (
          <Pressable
            style={styles.doneButton}
            onPress={() => router.replace('/profile/settings')}
            accessibilityRole="button"
            accessibilityLabel="Return to settings"
          >
            <Text style={styles.doneButtonText}>Return to Settings</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: AppColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.primary },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  header: { alignItems: 'center', marginTop: 8, marginBottom: 18 },
  backButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border.gold, position: 'absolute', left: 0, top: 0 },
  title: { fontSize: 32, fontWeight: '700', color: colors.text.primary, textAlign: 'center', marginTop: 12 },
  description: { textAlign: 'center', color: colors.text.secondary, fontSize: 15, lineHeight: 22, marginBottom: 18 },
  scopeCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border.gold, padding: 16, marginBottom: 12 },
  scopeText: { flex: 1 },
  scopeLabel: { color: colors.text.muted, fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  scopeValue: { color: colors.text.primary, fontSize: 16, fontFamily: 'Inter_700Bold', marginTop: 2 },
  loadingCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 18, backgroundColor: colors.surface, borderRadius: 18, marginBottom: 12 },
  loadingText: { color: colors.text.secondary, fontFamily: 'Inter_500Medium' },
  summaryCard: { backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border.gold, padding: 16, marginBottom: 12 },
  sectionTitle: { color: colors.text.primary, fontSize: 16, fontFamily: 'Inter_700Bold', marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { width: '31%', minHeight: 72, justifyContent: 'center', alignItems: 'center', borderRadius: 12, backgroundColor: colors.surfaceLight, padding: 8 },
  statValue: { color: colors.gold.DEFAULT, fontSize: 20, fontFamily: 'Inter_700Bold' },
  statLabel: { color: colors.text.secondary, fontSize: 11, textAlign: 'center', marginTop: 4 },
  preserveCard: { backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border.DEFAULT, padding: 16, marginBottom: 12 },
  preserveText: { color: colors.text.secondary, lineHeight: 20, fontSize: 13 },
  blockedCard: { flexDirection: 'row', gap: 10, backgroundColor: colors.status.error + '18', borderRadius: 18, borderWidth: 1, borderColor: colors.status.error, padding: 16, marginBottom: 12 },
  blockedText: { flex: 1 },
  blockedTitle: { color: colors.status.error, fontFamily: 'Inter_700Bold', fontSize: 15 },
  blockedBody: { color: colors.text.secondary, lineHeight: 20, marginTop: 4 },
  errorCard: { backgroundColor: colors.status.error + '18', borderRadius: 14, padding: 14, marginBottom: 12 },
  errorText: { color: colors.status.error, textAlign: 'center', fontFamily: 'Inter_600SemiBold' },
  resultCard: { backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border.gold, padding: 16, marginBottom: 12 },
  resultTitle: { color: colors.gold.DEFAULT, fontSize: 18, fontFamily: 'Inter_700Bold', marginBottom: 10 },
  resultText: { color: colors.text.secondary, marginTop: 4 },
  confirmCard: { backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border.gold, padding: 16 },
  confirmLabel: { color: colors.text.secondary, marginTop: 10, fontFamily: 'Inter_500Medium' },
  confirmPhrase: { color: colors.text.primary, marginTop: 4, fontFamily: 'Inter_700Bold', letterSpacing: 1 },
  input: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border.DEFAULT, backgroundColor: colors.primary, color: colors.text.primary, paddingHorizontal: 14, marginTop: 10 },
  warningText: { color: colors.status.error, fontFamily: 'Inter_600SemiBold', textAlign: 'center', marginTop: 10 },
  resetButton: { height: 48, borderRadius: 24, backgroundColor: colors.status.error, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  resetButtonText: { color: '#FFFFFF', fontFamily: 'Inter_700Bold', fontSize: 15 },
  disabled: { opacity: 0.45 },
  doneButton: { height: 48, borderRadius: 24, backgroundColor: colors.gold.DEFAULT, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  doneButtonText: { color: colors.primary, fontFamily: 'Inter_700Bold', fontSize: 15 },
});
