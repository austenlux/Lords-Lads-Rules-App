import React from 'react';
import {View, Text, StyleSheet} from 'react-native';

const ExpansionDivider = () => (
  <View style={styles.container}>
    <View style={styles.row}>
      <View style={styles.hairline} />
      <Text style={styles.label}>EXPANSIONS</Text>
      <View style={styles.hairline} />
    </View>
  </View>
);

const styles = StyleSheet.create({
  container: {
    marginVertical: 32,
    paddingHorizontal: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  hairline: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(187,134,252,0.25)',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(187,134,252,0.6)',
    letterSpacing: 1.2,
  },
});

export default ExpansionDivider;
