const createWebpackConfig = require('@analytics-demo/angular-demo/webpack');

module.exports = createWebpackConfig({
  project: __dirname,
  name: 'fieldshopProducts',
  exposes: { './Page': './src/page.ts' },
});
