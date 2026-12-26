import React from 'react';
import { haptic } from '../../../utils/haptics';
import { ScrollView, TouchableOpacity, Text, StyleSheet, View } from 'react-native';
import { FontAwesome5 as Icon } from '@expo/vector-icons';
import type { Vehicle } from '../../../domain/entities/Vehicle';
import { colors } from '../../../theme/colors';
import { spacing, radius } from '../../../theme/spacing';
import { typeScale } from '../../../theme/typography';
import { formatVehicleName } from '../../../utils/format';
import { vehicleTypeIcon } from '../../../utils/vehicleType';
import EncryptedImage from '@/screens/components/EncryptedImage';
import { useThemedStyles } from '@/theme/readability';

interface Props {
  vehicles: Vehicle[];
  activeId: string | null;
  onSelect: (id: string) => void;
}

export default function VehicleSelector({ vehicles, activeId, onSelect }: Props) {
  const styles = useThemedStyles(baseStyles);
  if (vehicles.length === 0) return null;

  const cards = vehicles.map((vehicle) => {
    const active = vehicle.id === activeId;

    return (
      <TouchableOpacity
        key={vehicle.id}
        style={[styles.card, vehicles.length === 1 && styles.cardSingle, active && styles.cardActive]}
        onPress={() => {
          haptic.selection();
          onSelect(vehicle.id);
        }}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
      >
        <View style={[styles.imageWrap, active && styles.imageWrapActive]}>
          {vehicle.photoPath ? (
            <EncryptedImage path={vehicle.photoPath} style={styles.image} />
          ) : (
            <Icon name={vehicleTypeIcon(vehicle.vehicleType)} size={18} color={active ? colors.accent : colors.text2} />
          )}
        </View>

        <View style={styles.info}>
          <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
            {formatVehicleName(vehicle.make, vehicle.model, vehicle.nickname)}
          </Text>
        </View>
      </TouchableOpacity>
    );
  });

  if (vehicles.length === 1) {
    return <View style={styles.singleContainer}>{cards}</View>;
  }

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.container}>
      {cards}
    </ScrollView>
  );
}

const baseStyles = StyleSheet.create({
  scroll: {
    flexGrow: 0
  },

  container: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm
  },

  singleContainer: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm
  },

  card: {
    height: 64,
    minWidth: 200,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.bg1,
    borderWidth: 1,
    borderColor: colors.border1,
    gap: spacing.sm
  },

  cardSingle: {
    alignSelf: 'stretch'
  },

  cardActive: {
    backgroundColor: colors.accentMuted,
    borderColor: colors.accent,
    shadowColor: colors.accent,
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: {
      width: 0,
      height: 4
    },
    elevation: 5
  },

  imageWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.bg3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border1
  },

  imageWrapActive: {
    backgroundColor: colors.bg2,
    borderColor: colors.accent
  },

  image: {
    width: '100%',
    height: '100%'
  },

  info: {
    flex: 1
  },

  label: {
    fontSize: typeScale.bodyMedium,
    fontWeight: '600',
    color: colors.text1,
    textAlign: 'left'
  },

  labelActive: {
    color: colors.text0,
    fontWeight: '800'
  }
});
