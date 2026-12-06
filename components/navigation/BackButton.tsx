
import { ChevronLeft } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';

interface BackButtonProps {
  onPress: () => void;
  accessibilityLabel?: string;
  disabled?: boolean;
}

export default function BackButton({
  onPress,
  accessibilityLabel = 'Go back',
  disabled = false,
}: BackButtonProps) {
  const { colors } = useTheme();
  const isDark = colors.primary.toLowerCase() === '#0a0a0a';

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      style={[
        styles.button,
        { shadowOpacity: isDark ? 0.2 : 0.12 },
        disabled && styles.buttonDisabled,
      ]}
    >
      <View
        style={[
          styles.buttonGlass,
          {
            backgroundColor: isDark ? '#141210' : '#FFFCF7',
            borderColor: isDark ? '#30271A' : '#E5D3AC',
            borderWidth: StyleSheet.hairlineWidth,
          },
        ]}
        pointerEvents="none"
      >
        <ChevronLeft
          size={22}
          color={isDark ? '#F5EBD7' : '#4A3820'}
          strokeWidth={2}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonGlass: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
});
