import { InquiryStatus, OrderStatus, PaymentStatus } from '@/types';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/hooks/useTheme';

interface BadgeProps {
  label: string;
  variant?: 'default' | 'gold' | 'success' | 'warning' | 'error' | 'info';
  size?: 'xs' | 'sm' | 'md';
}

export function Badge({ label, variant = 'default', size = 'md' }: BadgeProps) {
  const { colors } = useTheme();
  const variantColors = {
    default: { bg: colors.surfaceLight, text: colors.text.secondary },
    gold: { bg: colors.border.gold, text: colors.gold.DEFAULT },
    success: { bg: 'rgba(76, 175, 80, 0.15)', text: colors.status.success },
    warning: { bg: 'rgba(255, 193, 7, 0.15)', text: colors.status.warning },
    error: { bg: 'rgba(244, 67, 54, 0.15)', text: colors.status.error },
    info: { bg: 'rgba(33, 150, 243, 0.15)', text: colors.status.info },
  };

  const sizeStyles = {
    xs: { paddingHorizontal: 6, paddingVertical: 3, fontSize: 10 },
    sm: { paddingHorizontal: 8, paddingVertical: 4, fontSize: 11 },
    md: { paddingHorizontal: 12, paddingVertical: 6, fontSize: 12 },
  };

  const { bg, text } = variantColors[variant];
  const { paddingHorizontal, paddingVertical, fontSize } = sizeStyles[size];

  return (
    <View style={[styles.badge, { backgroundColor: bg, paddingHorizontal, paddingVertical }]}>
      <Text style={[styles.text, { color: text, fontSize }]}>
        {label}
      </Text>
    </View>
  );
}

// Order Status Badge
export const orderStatusLabels: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  processing: 'Processing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded'
};

export const orderStatusVariants: Record<OrderStatus, BadgeProps['variant']> = {
  pending: 'warning',
  confirmed: 'info',
  processing: 'info',
  shipped: 'info',
  delivered: 'success',
  cancelled: 'error',
  refunded: 'success'
};

export function OrderStatusBadge({
  status,
  size = 'md',
}: { status: OrderStatus; size?: BadgeProps['size'] }) {
  return (
    <Badge
      label={orderStatusLabels[status]}
      variant={orderStatusVariants[status]}
      size={size}
    />
  );
}

// Payment Status Badge
const paymentStatusLabels: Record<PaymentStatus, string> = {
  pending: 'Payment Pending',
  paid: 'Paid',
  failed: 'Payment Failed',
  refunded: 'Refunded',
};

const paymentStatusVariants: Record<PaymentStatus, BadgeProps['variant']> = {
  pending: 'warning',
  paid: 'success',
  failed: 'error',
  refunded: 'info',
};

export function PaymentStatusBadge({
  status,
  size = 'md',
}: { status: PaymentStatus; size?: BadgeProps['size'] }) {
  return (
    <Badge
      label={paymentStatusLabels[status]}
      variant={paymentStatusVariants[status]}
      size={size}
    />
  );
}

// Inquiry Status Badge
const inquiryStatusLabels: Record<InquiryStatus, string> = {
  new: 'New',
  read: 'Read',
  replied: 'Replied',
};

const inquiryStatusVariants: Record<InquiryStatus, BadgeProps['variant']> = {
  new: 'error',
  read: 'warning',
  replied: 'success',
};

export function InquiryStatusBadge({ status }: { status: InquiryStatus }) {
  return (
    <Badge
      label={inquiryStatusLabels[status]}
      variant={inquiryStatusVariants[status]}
      size="sm"
    />
  );
}

// Gold Purity Badge
export function GoldPurityBadge({ purity }: { purity: string }) {
  return (
    <Badge label={purity} variant="gold" size="sm" />
  );
}

// Stock Badge
export function StockBadge({ quantity }: { quantity: number }) {
  const { colors, isDark } = useTheme();

  const stockStyle = isDark
    ? {
      backgroundColor:
        quantity === 0
          ? 'rgba(244, 67, 54, 0.14)'
          : quantity <= 5
            ? 'rgba(201, 168, 76, 0.14)'
            : 'rgba(76, 175, 80, 0.12)',
      textColor:
        quantity === 0
          ? colors.status.error
          : quantity <= 5
            ? '#D7B85A'
            : colors.status.success,
    }
    : null;

  if (quantity === 0) {
    return stockStyle ? (
      <Badge label="Out of Stock" variant="error" size="sm" />
    ) : (
      <Badge label="Out of Stock" variant="error" size="sm" />
    );
  }

  if (quantity <= 5) {
    return stockStyle ? (
      <View
        style={{
          backgroundColor: stockStyle.backgroundColor,
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderRadius: 12,
          alignSelf: 'flex-start',
        }}
      >
        <Text
          style={{
            color: stockStyle.textColor,
            fontFamily: 'Inter_600SemiBold',
            fontSize: 11,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
          }}
        >
          Low Stock ({quantity})
        </Text>
      </View>
    ) : (
      <Badge label={`Low Stock (${quantity})`} variant="warning" size="sm" />
    );
  }

  return <Badge label="In Stock" variant="success" size="sm" />;
}


const styles = StyleSheet.create({
  badge: {
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: 'Inter_600SemiBold',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
