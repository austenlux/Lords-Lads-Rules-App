const React = require('react');
const { View } = require('react-native');

// SVG files import as components via react-native-svg-transformer; render a plain View in tests.
module.exports = function SvgMock(props) {
  return React.createElement(View, { ...props, testID: props.testID || 'svg' });
};
