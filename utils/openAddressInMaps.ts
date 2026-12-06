import { Alert, Linking, Platform } from 'react-native';

export type MappableAddress = {
  address_line1: string;
  address_line2?: string | null;
  city: string;
  province: string;
  postal_code: string;
};

export async function openAddressInMaps(address: MappableAddress): Promise<void> {
  const query = [
    address.address_line1,
    address.address_line2,
    address.city,
    address.province,
    address.postal_code,
  ].filter(Boolean).join(', ');

  if (!query) {
    Alert.alert('Address unavailable', 'A shipping address is not available for this order.');
    return;
  }

  const encodedQuery = encodeURIComponent(query);
  const url = Platform.OS === 'ios'
    ? `http://maps.apple.com/?q=${encodedQuery}`
    : `https://www.google.com/maps/search/?api=1&query=${encodedQuery}`;

  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Unable to open maps', 'Please try again.');
  }
}
