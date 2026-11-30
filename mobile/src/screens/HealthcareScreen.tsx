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
import * as DocumentPicker from 'expo-document-picker';
import { healthcareApi } from '../api/client';
import { colors } from '../theme';
import type { MedicalRecord } from '../types/api';

const RECORD_TYPES = ['blood_report', 'lab_report', 'xray', 'mri', 'ct_scan', 'prescription'];

export const HealthcareScreen: React.FC = () => {
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [title, setTitle] = useState('');
  const [recordType, setRecordType] = useState('blood_report');
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    const res = await healthcareApi.records();
    setRecords(res.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUpload = async () => {
    const pick = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/*'],
      copyToCacheDirectory: true,
    });
    if (pick.canceled || !pick.assets[0]) return;
    const asset = pick.assets[0];
    setUploading(true);
    try {
      await healthcareApi.uploadRecord({
        uri: asset.uri,
        fileName: asset.name,
        mimeType: asset.mimeType || 'application/pdf',
        title: title.trim() || asset.name,
        recordType,
      });
      setTitle('');
      await load();
      Alert.alert('Uploaded', 'Document encrypted at rest with Fernet AES-128/HMAC.');
    } catch {
      Alert.alert('Upload Failed', 'Supported types: PDF, PNG, JPEG.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.disclaimer}>
        <Text style={styles.disclaimerTitle}>Non-Diagnostic Notice</Text>
        <Text style={styles.disclaimerText}>
          AI explanations summarize uploaded text and reference values for educational context only.
          Verified clinical diagnoses must come from a licensed healthcare professional.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Upload Encrypted Medical Record</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="Document title (e.g. Annual Blood Panel)"
          placeholderTextColor={colors.muted}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.typeRow}>
          {RECORD_TYPES.map((t) => (
            <Pressable
              key={t}
              onPress={() => setRecordType(t)}
              style={[styles.chip, recordType === t && styles.chipActive]}
            >
              <Text style={recordType === t ? styles.chipActiveText : styles.chipText}>{t}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Pressable style={styles.btn} onPress={() => void handleUpload()} disabled={uploading}>
          <Text style={styles.btnText}>
            {uploading ? 'Encrypting & Uploading...' : 'Pick PDF or Medical Image'}
          </Text>
        </Pressable>
      </View>

      {records.map((rec) => (
        <View key={rec.id} style={styles.card}>
          <Text style={styles.recordTitle}>{rec.title}</Text>
          <Text style={styles.muted}>
            Type: {rec.record_type} • File: {rec.file_name}
          </Text>
          {rec.ai_summary ? (
            <View style={styles.aiBox}>
              <Text style={styles.aiLabel}>AI Explanation (Not a Clinical Diagnosis)</Text>
              <Text style={styles.aiText}>{rec.ai_summary}</Text>
            </View>
          ) : (
            <Text style={styles.muted}>Summary generating...</Text>
          )}
        </View>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  disclaimer: {
    backgroundColor: '#1e293b',
    borderColor: colors.warning,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  disclaimerTitle: { color: colors.warning, fontWeight: '700', fontSize: 13 },
  disclaimerText: { color: colors.text, fontSize: 12, marginTop: 4 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: { color: colors.primary, fontSize: 14, fontWeight: '700', marginBottom: 8 },
  input: {
    backgroundColor: colors.bg,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
  },
  typeRow: { flexDirection: 'row', marginBottom: 10 },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginRight: 8,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.muted, fontSize: 12 },
  chipActiveText: { color: colors.bg, fontWeight: '700', fontSize: 12 },
  btn: { backgroundColor: colors.primary, borderRadius: 8, paddingVertical: 11, alignItems: 'center' },
  btnText: { color: colors.bg, fontWeight: '700', fontSize: 13 },
  recordTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 12, marginTop: 4 },
  aiBox: {
    backgroundColor: colors.bg,
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  aiLabel: { color: colors.accent, fontSize: 11, fontWeight: '700', marginBottom: 4 },
  aiText: { color: colors.text, fontSize: 13 },
});
