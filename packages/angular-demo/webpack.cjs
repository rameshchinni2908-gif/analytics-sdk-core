const { readFileSync, existsSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const { parseEnv } = require('node:util');

module.exports = ({ project, name, exposes }) => {
  const angularBuilder = require.resolve('@angular-devkit/build-angular/package.json', { paths: [project] });
  const webpack = require(require.resolve('webpack', { paths: [dirname(angularBuilder)] }));
  const localEnv = [resolve(__dirname, '../../.env'), resolve(project, '.env')]
    .filter((file) => existsSync(file))
    .reduce((values, file) => ({ ...values, ...parseEnv(readFileSync(file, 'utf8')) }), {});
  const env = { ...localEnv, ...process.env };
  const shared = {};

  for (const dependency of ['@angular/core', '@angular/common', '@angular/platform-browser', 'rxjs', '@analytics-demo/sdk']) {
    const manifest = dependency === '@analytics-demo/sdk'
      ? resolve(__dirname, '../sdk/package.json')
      : require.resolve(`${dependency}/package.json`, { paths: [project] });
    const version = require(manifest).version;
    shared[dependency] = { singleton: true, strictVersion: true, requiredVersion: version, version };
  }

  return {
    // The Angular dev builder injects its style runtime as a classic script.
    output: { uniqueName: name, publicPath: 'auto', scriptType: false, crossOriginLoading: 'anonymous', chunkLoadTimeout: 15000 },
    optimization: { runtimeChunk: false },
    plugins: [
      new webpack.container.ModuleFederationPlugin({
        name, filename: 'remoteEntry.js', library: { type: 'window', name }, exposes, shared
      }),
      new webpack.DefinePlugin({
        __ANALYTICS_CONFIG_URL__: JSON.stringify(env.ANALYTICS_CONFIG_URL || ''),
        __PRODUCTS_REMOTE_URL__: JSON.stringify(env.PRODUCTS_REMOTE_URL || ''),
        __CHECKOUT_REMOTE_URL__: JSON.stringify(env.CHECKOUT_REMOTE_URL || '')
      })
    ]
  };
};
