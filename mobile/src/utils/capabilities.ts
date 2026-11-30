import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Camera } from 'expo-camera';

export type ScanMode = 'lidar-ready' | 'camera-guided' | 'manual-fallback';

export interface DeviceCapabilities {
  platform: string;
  isPhysicalDevice: boolean;
  deviceName: string;
  osVersion: string;
  hasCamera: boolean;
  cameraPermissionGranted: boolean;
  supportsLiDAR: boolean;
  supportsSecureStore: boolean;
  recommendedScanMode: ScanMode;
}

const LIDAR_IOS_PATTERNS = [
  /iphone\s*(12|13|14|15|16|17)\s*pro/i,
  /ipad\s*pro/i,
];

export async function detectDeviceCapabilities(): Promise<DeviceCapabilities> {
  const platform = Platform.OS;
  const isPhysicalDevice = Boolean(Device.isDevice);
  const deviceName = Device.modelName || `${platform} device`;
  const osVersion = Device.osVersion || 'unknown';

  let supportsSecureStore = false;
  if (platform !== 'web') {
    try {
      supportsSecureStore = await SecureStore.isAvailableAsync();
    } catch {
      supportsSecureStore = false;
    }
  }

  let hasCamera = platform !== 'web' && isPhysicalDevice;
  let cameraPermissionGranted = false;
  if (platform !== 'web') {
    try {
      const perm = await Camera.getCameraPermissionsAsync();
      cameraPermissionGranted = perm.status === 'granted';
      hasCamera = true;
    } catch {
      hasCamera = isPhysicalDevice;
    }
  }

  const supportsLiDAR =
    platform === 'ios' &&
    isPhysicalDevice &&
    LIDAR_IOS_PATTERNS.some((re) => re.test(deviceName));

  let recommendedScanMode: ScanMode = 'manual-fallback';
  if (supportsLiDAR) {
    recommendedScanMode = 'lidar-ready';
  } else if (hasCamera) {
    recommendedScanMode = 'camera-guided';
  }

  return {
    platform,
    isPhysicalDevice,
    deviceName,
    osVersion,
    hasCamera,
    cameraPermissionGranted,
    supportsLiDAR,
    supportsSecureStore,
    recommendedScanMode,
  };
}
