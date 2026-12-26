const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Smart 3D Compare / Overlay figures (assets/smart3d/models).
config.resolver.assetExts.push('glb');
// Authored Ideal Form motion (bone matrices). Compare only.
config.resolver.assetExts.push('bin');

// One copy of three: fiber patches its loaders for React Native, and three/examples
// (GLTFLoader) must use that same copy or GLB files never load.
const threeEntry = require.resolve('three');
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'three') return { type: 'sourceFile', filePath: threeEntry };
  return (resolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = withNativeWind(config, { input: './global.css' });
