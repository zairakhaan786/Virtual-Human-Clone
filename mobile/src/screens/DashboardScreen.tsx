import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { authApi, dashboardApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { colors } from '../theme';
import type { DashboardData } from '../types/api';
import { detectDeviceCapabilities, type DeviceCapabilities } from '../utils/capabilities';

export const DashboardScreen: React.FC = () => {
  const { user, logout, refreshUser } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [caps, setCaps] = useState<DeviceCapabilities | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [dashRes, detectedCaps] = await Promise.all([
        dashboardApi.get(),
        detectDeviceCapabilities(),
      ]);
      setData(dashRes.data);
      setCaps(detectedCaps);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleConsent = async () => {
    if (!user) return;
    try {
      await authApi.updateConsent(!user.consent_given);
      await refreshUser();
    } catch {
      Alert.alert('Error', 'Could not update consent preference.');
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
        />
      }
    >
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>{user?.full_name || 'Digital Human Clone'}</Text>
          <Text style={styles.muted}>{user?.email || user?.phone}</Text>
        </View>
        <Pressable onPress={() => void logout()} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Digital Human Profile</Text>
        <Text style={styles.metric}>
          Completeness: {Math.round(data?.clone?.completeness ?? 0)}% • v{data?.clone?.version ?? 1}
        </Text>
        <Text style={styles.muted}>
          Body Type: {data?.clone?.body_type || 'unknown'} • BMI: {data?.clone?.bmi ?? 'N/A'}
        </Text>
        <Text style={styles.muted}>
          Height: {data?.clone?.height_cm ?? '--'} cm • Weight: {data?.clone?.weight_kg ?? '--'} kg
        </Text>
      </View>

      <View style={styles.row}>
        <View style={[styles.card, styles.half]}>
          <Text style={styles.cardTitle}>Fashion</Text>
          <Text style={styles.metric}>{data?.fashion.wardrobe_items ?? 0} Wardrobe</Text>
          <Text style={styles.muted}>
            Top Size: {data?.fashion.size_recommendation?.top_size || 'Need chest/waist'}
          </Text>
        </View>
        <View style={[styles.card, styles.half]}>
          <Text style={styles.cardTitle}>Healthcare</Text>
          <Text style={styles.metric}>{data?.health.medical_records ?? 0} Records</Text>
          <Text style={styles.muted}>
            {data?.health.active_medications ?? 0} meds • {data?.health.allergies ?? 0} allergies
          </Text>
        </View>
      </View>

      {caps ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Device & Sensor Capabilities</Text>
          <Text style={styles.muted}>
            Device: {caps.deviceName} ({caps.platform} {caps.osVersion})
          </Text>
          <Text style={styles.muted}>
            Scan Mode: {caps.recommendedScanMode} • Camera: {caps.hasCamera ? 'Yes' : 'No'} • LiDAR:{' '}
            {caps.supportsLiDAR ? 'Yes' : 'No'}
          </Text>
          <Text style={styles.muted}>
            Hardware Keychain / SecureStore: {caps.supportsSecureStore ? 'Enabled' : 'Web fallback'}
          </Text>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Privacy & Security</Text>
        <Text style={styles.muted}>
          Data Processing Consent: {user?.consent_given ? 'Granted' : 'Withdrawn'} • MFA:{' '}
          {user?.is_mfa_enabled ? 'Enabled' : 'Off'}
        </Text>
        <Pressable onPress={() => void toggleConsent()} style={styles.secondaryBtn}>
          <Text style={styles.secondaryText}>
            {user?.consent_given ? 'Withdraw Consent' : 'Grant Consent'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 12 },
  center: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 13, marginTop: 3 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  cardTitle: { color: colors.primary, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  metric: { color: colors.text, fontSize: 18, fontWeight: '700' },
  logoutBtn: {
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  logoutText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  secondaryBtn: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  secondaryText: { color: colors.primary, fontWeight: '600', fontSize: 13 },
});
