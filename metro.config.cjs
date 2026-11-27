const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Smart 3D Compare / Overlay figures (assets/smart3d/models).
config.resolver.assetExts.push('glb');

module.exports = withNativeWind(config, { input: './global.css' });
