import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { fashionApi } from '../api/client';
import { colors } from '../theme';
import type { BrandComparisonRow, WardrobeItem } from '../types/api';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

export const FashionScreen: React.FC = () => {
  const [wardrobe, setWardrobe] = useState<WardrobeItem[]>([]);
  const [brands, setBrands] = useState<BrandComparisonRow[]>([]);
  const [currency, setCurrency] = useState('USD');
  const [outfitSummary, setOutfitSummary] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState('tops');
  const [amountInr, setAmountInr] = useState('4500');
  const [convertedText, setConvertedText] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [wRes, bRes] = await Promise.all([
      fashionApi.wardrobe(),
      fashionApi.compareBrands(currency),
    ]);
    setWardrobe(wRes.data);
    setBrands(bRes.data.comparisons || bRes.data.items || []);
  }, [currency]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleOutfit = async () => {
    try {
      const res = await fashionApi.outfitRec({ occasion: 'smart_casual', currency });
      const data = res.data as { headline?: string; summary?: string; outfit?: string[] };
      setOutfitSummary(
        data.summary ||
          data.headline ||
          (Array.isArray(data.outfit) ? data.outfit.join(', ') : JSON.stringify(data)),
      );
    } catch {
      Alert.alert('Info', 'Update chest/waist measurements first to tailor outfits.');
    }
  };

  const handleConvert = async () => {
    try {
      const res = await fashionApi.convertCurrency(Number(amountInr) || 0, currency);
      setConvertedText(
        res.data.formatted || `${res.data.converted_amount ?? '--'} ${currency}`,
      );
    } catch {
      setConvertedText('Conversion unavailable');
    }
  };

  const handleAddWardrobe = async () => {
    if (!itemName.trim()) return;
    await fashionApi.addWardrobe({
      name: itemName.trim(),
      category: itemCategory,
      size: 'M',
    });
    setItemName('');
    await load();
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Multi-Currency Converter</Text>
        <View style={styles.currencyRow}>
          {CURRENCIES.map((c) => (
            <Pressable
              key={c}
              onPress={() => setCurrency(c)}
              style={[styles.chip, currency === c && styles.chipActive]}
            >
              <Text style={currency === c ? styles.chipActiveText : styles.chipText}>{c}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.inlineRow}>
          <TextInput
            style={styles.input}
            value={amountInr}
            onChangeText={setAmountInr}
            keyboardType="numeric"
            placeholder="INR amount"
            placeholderTextColor={colors.muted}
          />
          <Pressable style={styles.btn} onPress={() => void handleConvert()}>
            <Text style={styles.btnText}>Convert to {currency}</Text>
          </Pressable>
        </View>
        {convertedText ? <Text style={styles.result}>{convertedText}</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Outfit Recommendation</Text>
        <Pressable style={styles.btn} onPress={() => void handleOutfit()}>
          <Text style={styles.btnText}>Generate Outfit for My Clone</Text>
        </Pressable>
        {outfitSummary ? <Text style={styles.body}>{outfitSummary}</Text> : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Brand Fit Comparison ({currency})</Text>
        {brands.slice(0, 5).map((b, idx) => (
          <Text key={`${b.brand}-${idx}`} style={styles.muted}>
            • {b.brand} ({b.category}): Size {b.recommended_size} • Fit {b.fit_score}%
          </Text>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Wardrobe ({wardrobe.length})</Text>
        <View style={styles.inlineRow}>
          <TextInput
            style={styles.input}
            value={itemName}
            onChangeText={setItemName}
            placeholder="Item name (e.g. Oxford Shirt)"
            placeholderTextColor={colors.muted}
          />
          <TextInput
            style={[styles.input, { maxWidth: 90 }]}
            value={itemCategory}
            onChangeText={setItemCategory}
            placeholder="tops"
            placeholderTextColor={colors.muted}
          />
        </View>
        <Pressable style={styles.btn} onPress={() => void handleAddWardrobe()}>
          <Text style={styles.btnText}>Add to Wardrobe</Text>
        </Pressable>
        {wardrobe.slice(0, 6).map((w) => (
          <Text key={w.id} style={styles.muted}>
            • {w.name} ({w.category}{w.size ? `, ${w.size}` : ''})
          </Text>
        ))}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { color: colors.primary, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  currencyRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.muted, fontSize: 12 },
  chipActiveText: { color: colors.bg, fontWeight: '700', fontSize: 12 },
  inlineRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 8 },
  input: {
    flex: 1,
    backgroundColor: colors.bg,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  btn: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  btnText: { color: colors.bg, fontWeight: '700', fontSize: 13 },
  result: { color: colors.success, fontSize: 15, fontWeight: '700', marginTop: 4 },
  body: { color: colors.text, fontSize: 13, marginTop: 8 },
  muted: { color: colors.muted, fontSize: 13, marginTop: 4 },
});
