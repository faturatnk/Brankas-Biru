import {
  DocumentPackage,
  FamilyMember,
  UserProfile,
  VaultDocument,
  VaultSettings,
  WidgetConfig,
} from '../types/vault';
import { createStandardIndonesianPackages } from './standardPackages';

// Clean empty initial state for fresh BrankasBiru installations (zero sample docs/profile/members; standard Indonesian checklists only)
export function createInitialSeedData(): {
  profile: UserProfile;
  settings: VaultSettings;
  members: FamilyMember[];
  widgets: WidgetConfig[];
  documents: VaultDocument[];
  packages: DocumentPackage[];
} {
  const profile: UserProfile = {
    nickname: '',
    fullName: '',
    nik: '',
    birthPlace: '',
    birthDate: '',
    birthPlaceDate: '',
    gender: '',
    address: '',
    phone: '',
    email: '',
    lastEducation: '',
  };

  const settings: VaultSettings = {
    theme: 'light',
    language: 'system',
    pinEnabled: true,
    biometricEnabled: false,
    biometricAutoPrompt: true,
    autoLockMinutes: 5,
    askScanType: true,
    smartCamera: true,
    emergencyEnabled: true,
    tourCompleted: false,
  };

  const widgets: WidgetConfig[] = [
    {
      id: 'w-pinned',
      type: 'pinned_docs',
      title: 'Dokumen Sematan Cepat',
      description: 'Akses 1-tap ke KTP, KK, atau SIM favorit langsung di Beranda.',
      enabled: true,
    },
    {
      id: 'w-expiry',
      type: 'expiry_radar',
      title: 'Radar Masa Berlaku',
      description: 'Pantau dokumen yang akan kedaluwarsa dalam 30 hari ke depan.',
      enabled: true,
    },
    {
      id: 'w-family',
      type: 'family_switch',
      title: 'Brankas Anggota',
      description: 'Filter dokumen berdasarkan anggota keluarga secara cepat.',
      enabled: true,
    },
  ];

  return {
    profile,
    settings,
    members: [],
    widgets,
    documents: [],
    packages: createStandardIndonesianPackages(),
  };
}
