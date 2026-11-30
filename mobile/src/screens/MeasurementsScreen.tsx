import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { cloneApi } from '../api/client';
import { colors } from '../theme';
import type { CloneProfile, MeasurementHistoryItem, SizeRecommendation } from '../types/api';
import { detectDeviceCapabilities, type DeviceCapabilities } from '../utils/capabilities';

export const MeasurementsScreen: React.FC = () => {
  const [clone, setClone] = useState<CloneProfile | null>(null);
  const [history, setHistory] = useState<MeasurementHistoryItem[]>([]);
  const [sizes, setSizes] = useState<SizeRecommendation | null>(null);
  const [caps, setCaps] = useState<DeviceCapabilities | null>(null);
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [chest, setChest] = useState('');
  const [waist, setWaist] = useState('');
  const [hip, setHip] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [cRes, hRes, sRes, dCaps] = await Promise.all([
      cloneApi.get(),
      cloneApi.history(),
      cloneApi.sizeRec(),
      detectDeviceCapabilities(),
    ]);
    setClone(cRes.data);
    setHistory(hRes.data);
    setSizes(sRes.data);
    setCaps(dCaps);
    setHeight(cRes.data.height_cm?.toString() || '');
    setWeight(cRes.data.weight_kg?.toString() || '');
    setChest(cRes.data.chest_cm?.toString() || '');
    setWaist(cRes.data.waist_cm?.toString() || '');
    setHip(cRes.data.hip_cm?.toString() || '');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await cloneApi.update({
        ...(height ? { height_cm: Number(height) } : {}),
        ...(weight ? { weight_kg: Number(weight) } : {}),
        ...(chest ? { chest_cm: Number(chest) } : {}),
        ...(waist ? { waist_cm: Number(waist) } : {}),
        ...(hip ? { hip_cm: Number(hip) } : {}),
      });
      await load();
      Alert.alert('Saved', 'Body measurements updated and new snapshot recorded.');
    } catch {
      Alert.alert('Validation Error', 'Check measurement ranges (cm / kg).');
    } finally {
      setSaving(false);
    }
  };

  const handleFacePhotoUpload = async () => {
    if (!caps?.hasCamera) {
      const pick = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      });
      if (pick.canceled || !pick.assets[0]) return;
      await cloneApi.uploadFacePhoto(
        pick.assets[0].uri,
        pick.assets[0].fileName || 'face.jpg',
        pick.assets[0].mimeType || 'image/jpeg',
      );
      Alert.alert('Encrypted', 'Face photo encrypted and stored on backend.');
      return;
    }
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert('Permission needed', 'Enable camera permission to capture a face scan.');
      return;
    }
    const cap = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (cap.canceled || !cap.assets[0]) return;
    await cloneApi.uploadFacePhoto(
      cap.assets[0].uri,
      cap.assets[0].fileName || 'face.jpg',
      cap.assets[0].mimeType || 'image/jpeg',
    );
    Alert.alert('Encrypted', 'Face photo encrypted and stored on backend.');
  };

  if (!clone) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Body Measurements (v{clone.version})</Text>
        <Text style={styles.muted}>
          BMI: {clone.bmi ?? '--'} • Body Type: {clone.body_type || 'unknown'}
        </Text>

        {[
          ['Height (cm)', height, setHeight],
          ['Weight (kg)', weight, setWeight],
          ['Chest (cm)', chest, setChest],
          ['Waist (cm)', waist, setWaist],
          ['Hip (cm)', hip, setHip],
        ].map(([label, val, setter]) => (
          <View key={label as string} style={styles.fieldRow}>
            <Text style={styles.label}>{label as string}</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={val as string}
              onChangeText={setter as (v: string) => void}
              placeholder="--"
              placeholderTextColor={colors.muted}
            />
          </View>
        ))}

        <Pressable style={styles.primaryBtn} onPress={() => void handleSave()} disabled={saving}>
          <Text style={styles.primaryText}>{saving ? 'Saving...' : 'Save Measurements'}</Text>
        </Pressable>

        <Pressable style={styles.secondaryBtn} onPress={() => void handleFacePhotoUpload()}>
          <Text style={styles.secondaryText}>
            {caps?.supportsLiDAR
              ? 'LiDAR-Ready Face Capture'
              : caps?.hasCamera
                ? 'Capture Encrypted Face Photo'
                : 'Upload Encrypted Face Photo'}
          </Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Clothing Size Prediction</Text>
        <Text style={styles.body}>
          Top: {sizes?.top_size || '--'} • Bottom: {sizes?.bottom_size || '--'} • EU Shoe:{' '}
          {sizes?.footwear_eu || '--'}
        </Text>
        {sizes?.notes || sizes?.detail ? (
          <Text style={styles.muted}>{sizes.notes || sizes.detail}</Text>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Measurement History ({history.length})</Text>
        {history.slice(0, 6).map((m) => (
          <Text key={m.id} style={styles.muted}>
            • {m.recorded_at.slice(0, 10)}: {m.height_cm ?? '--'}cm, {m.weight_kg ?? '--'}kg,
            chest {m.chest_cm ?? '--'} / waist {m.waist_cm ?? '--'}
          </Text>
        ))}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  center: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center' },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { color: colors.primary, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  body: { color: colors.text, fontSize: 15, fontWeight: '600' },
  muted: { color: colors.muted, fontSize: 13, marginTop: 4 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  label: { color: colors.text, fontSize: 13 },
  input: {
    width: 110,
    backgroundColor: colors.bg,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    textAlign: 'right',
  },
  primaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 14,
  },
  primaryText: { color: colors.bg, fontWeight: '700' },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  secondaryText: { color: colors.accent, fontWeight: '600' },
});
