// webpack.rules.js
module.exports = [
  // Add support for native node modules
  {
    test: /native_modules[/\\].+\.node$/,
    use: 'node-loader',
  },
  {
    test: /[/\\]node_modules[/\\].+\.(m?js|node)$/,
    parser: { amd: false },
    use: {
      loader: '@vercel/webpack-asset-relocator-loader',
      options: {
        outputAssetBase: 'native_modules',
      },
    },
  },

  {
    test: /\.html$/,
    exclude: [/app\.html$/],
    type: 'asset/source',
  },
  {
  test: /\.(svg|png|jpe?g|webp|gif|mp3|wav|ogg|m4a)$/i,
  type: 'asset/resource',
  generator: {
    filename: 'assets/[name][ext]',
  },
},
  
];