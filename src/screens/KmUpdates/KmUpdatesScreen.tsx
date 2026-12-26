import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, FlatList } from 'react-native';
import { useRoute } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { FontAwesome5 as Icon } from '@expo/vector-icons';

import type { RootStackParamList } from '../../app/navigation/routes';
import { colors } from '../../theme/colors';
import { spacing, radius } from '../../theme/spacing';
import { typography, typeScale } from '../../theme/typography';
import { useKmUpdates } from '../../hooks/useKmUpdates';
import { useVehicles } from '../../hooks/useVehicles';
import { formatDate } from '../../utils/date';
import { formatOdometer } from '../../utils/format';
import type { KmUpdate } from '../../domain/entities/KmUpdate';
import EmptyState from '../components/EmptyState';
import AlertModal from '../components/AlertModal';
import { useFeedback } from '../components/feedback/Feedbackprovider';
import { haptic } from '@/utils/haptics';
import VehicleHistoryLayout from '../Vehicles/components/VehicleHistoryLayout';
import KmUpdateModal, { type KmUpdateFormData } from './KmUpdateModal';
import { useThemedStyles } from '@/theme/readability';

type Props = NativeStackScreenProps<RootStackParamList, 'KmUpdates'>;

export default function KmUpdatesScreen() {
  const styles = useThemedStyles(baseStyles);
  const { t } = useTranslation();
  const route = useRoute<Props['route']>();
  const { vehicleId } = route.params;
  const { vehicles } = useVehicles();
  const { showToast } = useFeedback();
  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? null;
  const { entries, loading, getReferenceOdometer, addUpdate, updateEntry, deleteEntry } = useKmUpdates(vehicleId);

  const [modalVisible, setModalVisible] = useState(false);
  const [editTarget, setEditTarget] = useState<KmUpdate | null>(null);
  const [actionTarget, setActionTarget] = useState<KmUpdate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const handleSave = async (data: KmUpdateFormData) => {
    if (editTarget) {
      await updateEntry(editTarget.id, {
        dateTs: data.dateTs,
        odometerKm: data.odometerKm,
        notes: data.notes
      });
      showToast({ titleKey: 'toast.kmUpdateUpdated', variant: 'success' });
    } else {
      await addUpdate({
        vehicleId,
        dateTs: data.dateTs,
        odometerKm: data.odometerKm,
        notes: data.notes
      });
      showToast({ titleKey: 'toast.kmUpdateAdded', variant: 'success' });
    }
  };

  return (
    <VehicleHistoryLayout title={t('kmUpdate.title')} onAdd={() => setModalVisible(true)} showAdd={!!vehicle}>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} size="large" />
        </View>
      ) : (
        <FlatList
          data={entries}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <EmptyState icon="tachometer-alt" title={t('kmUpdate.noEntries')} subtitle={t('kmUpdate.noEntriesSubtitle')} />
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.entry} onLongPress={() => setActionTarget(item)} activeOpacity={0.8}>
              <View style={styles.entryIcon}>
                <Icon name="tachometer-alt" size={14} color={colors.accent} />
              </View>
              <View style={styles.entryContent}>
                <View style={styles.entryTop}>
                  <Text style={styles.entryTitle} numberOfLines={1}>
                    {formatOdometer(item.odometerKm)}
                  </Text>
                  <Text style={styles.entryDateRight} numberOfLines={1}>
                    {formatDate(item.dateTs)}
                  </Text>
                </View>
                {item.notes ? (
                  <Text style={styles.entryNotes} numberOfLines={1}>
                    {item.notes}
                  </Text>
                ) : null}
              </View>
            </TouchableOpacity>
          )}
        />
      )}

      <AlertModal
        visible={!!actionTarget}
        onClose={() => setActionTarget(null)}
        icon="tachometer-alt"
        iconColor={colors.accentText}
        title={actionTarget ? formatOdometer(actionTarget.odometerKm) : ''}
        message={t('history.whatToDo')}
        actions={[
          {
            label: t('common.edit'),
            variant: 'primary',
            onPress: () => setEditTarget(actionTarget)
          },
          {
            label: t('common.delete'),
            variant: 'danger',
            onPress: () => setDeleteTarget(actionTarget?.id ?? null)
          },
          {
            label: t('common.cancel'),
            variant: 'secondary',
            onPress: () => {}
          }
        ]}
      />

      <AlertModal
        visible={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        icon="trash-alt"
        iconColor={colors.dangerText}
        title={t('kmUpdate.deleteTitle')}
        message={t('common.cannotBeUndone')}
        actions={[
          {
            label: t('common.cancel'),
            variant: 'secondary',
            onPress: () => {}
          },
          {
            label: t('common.delete'),
            variant: 'danger',
            onPress: async () => {
              if (!deleteTarget) return;
              await deleteEntry(deleteTarget);
              showToast({ titleKey: 'toast.kmUpdateDeleted', variant: 'success' });
            }
          }
        ]}
      />

      {vehicle && (
        <KmUpdateModal
          visible={modalVisible || !!editTarget}
          editEntry={editTarget}
          onClose={() => {
            setModalVisible(false);
            setEditTarget(null);
          }}
          onSave={handleSave}
          vehicle={vehicle}
          getReferenceOdometer={getReferenceOdometer}
        />
      )}
    </VehicleHistoryLayout>
  );
}

const baseStyles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: spacing.lg, paddingBottom: 120 },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg1,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border1,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.md
  },
  entryIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  entryContent: { flex: 1, gap: 3 },
  entryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md
  },
  entryTitle: { ...typography.bodyStrong, color: colors.text0 },
  entryDateRight: {
    fontSize: typeScale.captionLarge,
    color: colors.text2,
    fontWeight: '500'
  },
  entryNotes: { fontSize: typeScale.captionLarge, color: colors.text1 }
});
