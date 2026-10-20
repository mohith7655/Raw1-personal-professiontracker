import React from 'react';
import { Platform, Pressable, Share, StyleSheet, Text } from 'react-native';
import { libraryUrl } from '../lib/libraryLink';
import { color, hairline, radius, space, type } from '../theme';
import { toast } from './Toast';

export function LibraryLink({ itemId, title }: { itemId?: string; title: string }) {
  const share = async () => {
    try {
      const origin = Platform.OS === 'web' ? window.location.origin
        : process.env.EXPO_PUBLIC_SITE_URL || process.env.EXPO_PUBLIC_API_URL;
      if (!origin) throw new Error('The public website URL is not configured.');
      const url = libraryUrl(origin, itemId);
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(url);
        toast('Public link copied.');
      } else {
        await Share.share({ title, message: `${title}\n${url}` });
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not share the link.');
    }
  };
  return <Pressable onPress={() => void share()} accessibilityRole="button"
    accessibilityLabel={`Share link to ${title}`} style={styles.button}>
    <Text style={styles.word}>↗</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  button: { ...hairline, borderRadius: radius.full, paddingHorizontal: space(3), paddingVertical: space(1.5) },
  word: { ...type.body, color: color.primaryInk },
});
